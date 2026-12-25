// [Layer: Features/Responder/Pages]
// ResponderMessagesScreen.tsx -- Responder-to-Responder tactical messaging with SignalR realtime + 12s fallback polling.
// Strictly restricted to verified Responders & LDRRMO Administrators (Civilians never fetch messaging endpoints).
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. >= 44dp touch targets.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import {
  ArrowLeft,
  Hash,
  Lock,
  MessageSquare,
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
  User,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { TacticalHeader } from '@/Shared/TacticalHeader';
import { ClayCard } from '@/Shared/ClayCard';
import { useSession } from '@/Hooks/useSession';
import { useToasts } from '@/Hooks/useToasts';
import {
  fetchChannelMessages,
  fetchMessageChannels,
  generateClientMessageId,
  markMessageChannelRead,
  sendResponderMessage,
} from '@/Features/Responder/Endpoints/messagesApi';
import { onResponderMessage } from '@/Endpoints/signalrClient';
import { resolveAgency } from '@/Libs/Domain/uiSecurityHelpers';
import { useResponsiveLayout } from '@/LayoutStyles/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN, WEB_LAYOUT_COLORS } from '@/LayoutStyles/tokens';
import type {
  MessageChannelSummaryDto,
  MessageChannelType,
  ResponderMessageDto,
} from '@/Types/contracts';

type ChannelGroupFilter = 'ALL' | MessageChannelType;

interface ChannelGroupOption {
  key: ChannelGroupFilter;
  label: string;
}

const FALLBACK_POLL_INTERVAL_MS = 12000;
const PAGE_LIMIT = 50;
const MAX_BODY_CHARS = 2000;

const CHANNEL_GROUPS: readonly ChannelGroupOption[] = [
  { key: 'ALL', label: 'All' },
  { key: 'CommandAll', label: 'All Responders' },
  { key: 'UnitChannel', label: 'Unit' },
  { key: 'Direct', label: 'Direct' },
  { key: 'IncidentThread', label: 'Incidents' },
];

const CHANNEL_GROUP_ORDER: Readonly<Record<MessageChannelType, number>> = {
  CommandAll: 0,
  UnitChannel: 1,
  Direct: 2,
  IncidentThread: 3,
};

const formatMessageTimestamp = (isoUtc: string): string => {
  const parsed = new Date(isoUtc);
  if (Number.isNaN(parsed.getTime())) {
    return 'Just now';
  }
  const now = new Date();
  const sameDay =
    parsed.getFullYear() === now.getFullYear() &&
    parsed.getMonth() === now.getMonth() &&
    parsed.getDate() === now.getDate();

  const hours = String(parsed.getHours()).padStart(2, '0');
  const minutes = String(parsed.getMinutes()).padStart(2, '0');
  if (sameDay) {
    return `${hours}:${minutes}`;
  }
  const month = String(parsed.getMonth() + 1).padStart(2, '0');
  const day = String(parsed.getDate()).padStart(2, '0');
  return `${month}/${day} ${hours}:${minutes}`;
};

const resolveUnitBadgeColor = (unit?: string | null): string => {
  const upper = (unit ?? '').trim().toUpperCase();
  if (upper.includes('FIRE') || upper.includes('BFP')) return COLORS.agencyFire;
  if (upper.includes('PNP') || upper.includes('POLICE') || upper.includes('SECURITY')) {
    return COLORS.agencyPnp;
  }
  if (upper.includes('LDRRMO') || upper.includes('ADMIN')) return COLORS.cherry;
  return COLORS.agencyRhu;
};

const resolveChannelGroupBadgeLabel = (channelType: MessageChannelType): string => {
  if (channelType === 'CommandAll') return 'ALL RESPONDERS';
  if (channelType === 'UnitChannel') return 'UNIT CHANNEL';
  if (channelType === 'Direct') return 'DIRECT MESSAGE';
  return 'INCIDENT THREAD';
};

const mergeDeduplicatedMessages = (
  existing: ResponderMessageDto[],
  incoming: ResponderMessageDto[],
  prepend = false
): ResponderMessageDto[] => {
  const ordered = prepend ? [...incoming, ...existing] : [...existing, ...incoming];
  const seenIds = new Set<string>();
  const seenClientIds = new Set<string>();
  const result: ResponderMessageDto[] = [];

  for (const msg of ordered) {
    if (seenIds.has(msg.id)) {
      continue;
    }
    if (msg.clientMessageId && seenClientIds.has(msg.clientMessageId)) {
      continue;
    }
    seenIds.add(msg.id);
    if (msg.clientMessageId) {
      seenClientIds.add(msg.clientMessageId);
    }
    result.push(msg);
  }

  return result.sort((a, b) => {
    const diff = (Date.parse(a.createdAtUtc) || 0) - (Date.parse(b.createdAtUtc) || 0);
    if (diff !== 0) return diff;
    return a.id.localeCompare(b.id);
  });
};

const buildPreview = (body: string): string => {
  const cleaned = body.replace(/\s+/g, ' ').trim();
  return cleaned.length > 90 ? `${cleaned.slice(0, 87)}...` : cleaned;
};

export const ResponderMessagesScreen = (): React.ReactElement => {
  const layout = useResponsiveLayout();
  const { session, isLoading: isSessionLoading, signalrConnected } = useSession();
  const { showToast } = useToasts();

  const isCivilian = (session?.role ?? '').toLowerCase() === 'civilian';
  const isAuthorized =
    !isCivilian &&
    Boolean(session && (session.role === 'Responder' || session.role === 'LDRRMO_Admin'));

  const agency = resolveAgency(session?.unit);

  const [channels, setChannels] = useState<MessageChannelSummaryDto[]>([]);
  const [groupFilter, setGroupFilter] = useState<ChannelGroupFilter>('ALL');
  const [activeChannelKey, setActiveChannelKey] = useState<string>('');
  const [messages, setMessages] = useState<ResponderMessageDto[]>([]);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [nextBeforeUtc, setNextBeforeUtc] = useState<string | null>(null);

  const [isLoadingChannels, setIsLoadingChannels] = useState<boolean>(true);
  const [isLoadingMessages, setIsLoadingMessages] = useState<boolean>(false);
  const [isLoadingEarlier, setIsLoadingEarlier] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isSending, setIsSending] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [draftText, setDraftText] = useState<string>('');

  const flatListRef = useRef<FlatList<ResponderMessageDto> | null>(null);
  const activeChannelKeyRef = useRef<string>('');
  const draftClientMessageIdRef = useRef<string>(generateClientMessageId());

  activeChannelKeyRef.current = activeChannelKey;

  const sortedChannels = useMemo<MessageChannelSummaryDto[]>(() => {
    return [...channels].sort((a, b) => {
      const groupDiff =
        (CHANNEL_GROUP_ORDER[a.channelType] ?? 9) -
        (CHANNEL_GROUP_ORDER[b.channelType] ?? 9);
      if (groupDiff !== 0) return groupDiff;
      const timeDiff =
        (Date.parse(b.lastMessageAtUtc ?? '') || 0) -
        (Date.parse(a.lastMessageAtUtc ?? '') || 0);
      if (timeDiff !== 0) return timeDiff;
      return a.title.localeCompare(b.title);
    });
  }, [channels]);

  const visibleChannels = useMemo<MessageChannelSummaryDto[]>(() => {
    if (groupFilter === 'ALL') {
      return sortedChannels;
    }
    return sortedChannels.filter((ch) => ch.channelType === groupFilter);
  }, [sortedChannels, groupFilter]);

  const activeChannel = useMemo<MessageChannelSummaryDto | null>(() => {
    if (!activeChannelKey) return null;
    return (
      channels.find(
        (ch) => ch.channelKey.toLowerCase() === activeChannelKey.toLowerCase()
      ) ?? null
    );
  }, [channels, activeChannelKey]);

  const groupUnreadCounts = useMemo<Record<ChannelGroupFilter, number>>(() => {
    const counts: Record<ChannelGroupFilter, number> = {
      ALL: 0,
      CommandAll: 0,
      UnitChannel: 0,
      Direct: 0,
      IncidentThread: 0,
    };
    for (const ch of channels) {
      const unread = Math.max(0, ch.unreadCount || 0);
      counts.ALL += unread;
      counts[ch.channelType] = (counts[ch.channelType] ?? 0) + unread;
    }
    return counts;
  }, [channels]);

  const syncChannelRead = useCallback(
    async (channelKey: string): Promise<void> => {
      if (!isAuthorized || !channelKey) return;
      setChannels((prev) =>
        prev.map((ch) =>
          ch.channelKey.toLowerCase() === channelKey.toLowerCase()
            ? { ...ch, unreadCount: 0 }
            : ch
        )
      );
      try {
        await markMessageChannelRead(channelKey);
      } catch {
        // Non-blocking read cursor sync
      }
    },
    [isAuthorized]
  );

  const loadChannels = useCallback(
    async (quiet = false): Promise<MessageChannelSummaryDto[]> => {
      if (!isAuthorized) {
        setIsLoadingChannels(false);
        return [];
      }
      if (!quiet) {
        setIsLoadingChannels(true);
      }
      setLoadError(null);
      try {
        const list = await fetchMessageChannels();
        setChannels(list);

        if (list.length > 0 && !activeChannelKeyRef.current) {
          const commandAll = list.find(
            (ch) => ch.channelKey.toLowerCase() === 'command:all'
          );
          const unitChannel = list.find((ch) => ch.channelType === 'UnitChannel');
          const initial = commandAll ?? unitChannel ?? list[0];
          setActiveChannelKey(initial.channelKey);
        }
        return list;
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : 'Unable to load responder channels.';
        if (!quiet) {
          setLoadError(msg);
          showToast(msg, 'error');
        }
        return [];
      } finally {
        setIsLoadingChannels(false);
        setIsRefreshing(false);
      }
    },
    [isAuthorized, showToast]
  );

  const loadMessagesForChannel = useCallback(
    async (channelKey: string, quiet = false): Promise<void> => {
      if (!isAuthorized || !channelKey) return;
      if (!quiet) {
        setIsLoadingMessages(true);
      }
      setLoadError(null);
      try {
        const page = await fetchChannelMessages(channelKey, null, PAGE_LIMIT);
        if (activeChannelKeyRef.current.toLowerCase() !== channelKey.toLowerCase()) {
          return;
        }
        setMessages((prev) =>
          quiet ? mergeDeduplicatedMessages(prev, page.items, false) : page.items
        );
        if (!quiet) {
          setHasMore(page.hasMore);
          setNextBeforeUtc(page.nextBeforeUtc ?? null);
        }
        void syncChannelRead(channelKey);
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : 'Unable to load channel messages.';
        if (!quiet) {
          setLoadError(msg);
          showToast(msg, 'error');
        }
      } finally {
        setIsLoadingMessages(false);
      }
    },
    [isAuthorized, showToast, syncChannelRead]
  );

  useEffect(() => {
    if (!isAuthorized) {
      setIsLoadingChannels(false);
      return;
    }
    void loadChannels(false);
  }, [isAuthorized, loadChannels]);

  useEffect(() => {
    if (!isAuthorized || !activeChannelKey) {
      return;
    }
    setMessages([]);
    setHasMore(false);
    setNextBeforeUtc(null);
    setSendError(null);
    draftClientMessageIdRef.current = generateClientMessageId();
    void loadMessagesForChannel(activeChannelKey, false);
  }, [isAuthorized, activeChannelKey, loadMessagesForChannel]);

  useEffect(() => {
    if (!isAuthorized) return;

    const unsubscribe = onResponderMessage((incoming: ResponderMessageDto) => {
      const currentKey = activeChannelKeyRef.current;
      const isForActive =
        currentKey.length > 0 &&
        incoming.channelKey.toLowerCase() === currentKey.toLowerCase();
      const isFromOther = incoming.senderId !== session?.userId;

      if (isForActive) {
        setMessages((prev) => mergeDeduplicatedMessages(prev, [incoming], false));
        setTimeout(() => {
          flatListRef.current?.scrollToEnd({ animated: true });
        }, 60);
        if (isFromOther) {
          void syncChannelRead(currentKey);
        }
      }

      let foundChannel = false;
      setChannels((prev) => {
        const next = prev.map((ch) => {
          if (ch.channelKey.toLowerCase() !== incoming.channelKey.toLowerCase()) {
            return ch;
          }
          foundChannel = true;
          return {
            ...ch,
            lastMessagePreview: buildPreview(incoming.body),
            lastMessageAtUtc: incoming.createdAtUtc,
            unreadCount: isForActive
              ? 0
              : isFromOther
                ? Math.max(0, ch.unreadCount || 0) + 1
                : ch.unreadCount,
          };
        });
        return next;
      });

      if (!foundChannel) {
        void loadChannels(true);
      }
    });

    return () => {
      unsubscribe();
    };
  }, [isAuthorized, loadChannels, session?.userId, syncChannelRead]);

  useEffect(() => {
    if (!isAuthorized || signalrConnected) {
      return;
    }

    const timerId = setInterval(() => {
      void loadChannels(true);
      if (activeChannelKeyRef.current) {
        void loadMessagesForChannel(activeChannelKeyRef.current, true);
      }
    }, FALLBACK_POLL_INTERVAL_MS);

    return () => {
      clearInterval(timerId);
    };
  }, [isAuthorized, signalrConnected, loadChannels, loadMessagesForChannel]);

  const handleLoadEarlier = useCallback(async (): Promise<void> => {
    if (!isAuthorized || !activeChannelKey || !hasMore || !nextBeforeUtc || isLoadingEarlier) {
      return;
    }
    setIsLoadingEarlier(true);
    try {
      const olderPage = await fetchChannelMessages(
        activeChannelKey,
        nextBeforeUtc,
        PAGE_LIMIT
      );
      if (activeChannelKeyRef.current.toLowerCase() !== activeChannelKey.toLowerCase()) {
        return;
      }
      setMessages((prev) => mergeDeduplicatedMessages(prev, olderPage.items, true));
      setHasMore(olderPage.hasMore);
      setNextBeforeUtc(olderPage.nextBeforeUtc ?? null);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Unable to load earlier messages.';
      showToast(msg, 'error');
    } finally {
      setIsLoadingEarlier(false);
    }
  }, [activeChannelKey, hasMore, isAuthorized, isLoadingEarlier, nextBeforeUtc, showToast]);

  const handleSelectChannel = useCallback((channel: MessageChannelSummaryDto): void => {
    void Haptics.selectionAsync();
    setActiveChannelKey(channel.channelKey);
  }, []);

  const handleDraftChange = useCallback((text: string): void => {
    setDraftText(text);
    setSendError(null);
    if (text.trim().length === 0) {
      draftClientMessageIdRef.current = generateClientMessageId();
    }
  }, []);

  const handleSend = useCallback(async (): Promise<void> => {
    const trimmed = draftText.trim();
    if (!isAuthorized || !activeChannelKey || trimmed.length === 0 || isSending) {
      return;
    }
    setIsSending(true);
    setSendError(null);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    try {
      const sent = await sendResponderMessage({
        channelKey: activeChannelKey,
        body: trimmed,
        clientMessageId: draftClientMessageIdRef.current,
      });

      setDraftText('');
      draftClientMessageIdRef.current = generateClientMessageId();
      setMessages((prev) => mergeDeduplicatedMessages(prev, [sent], false));
      setChannels((prev) =>
        prev.map((ch) =>
          ch.channelKey.toLowerCase() === activeChannelKey.toLowerCase()
            ? {
                ...ch,
                lastMessagePreview: buildPreview(sent.body),
                lastMessageAtUtc: sent.createdAtUtc,
                unreadCount: 0,
              }
            : ch
        )
      );
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 60);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Failed to transmit responder message.';
      setSendError(msg);
      showToast(msg, 'error');
    } finally {
      setIsSending(false);
    }
  }, [activeChannelKey, draftText, isAuthorized, isSending, showToast]);

  const handleManualRefresh = useCallback((): void => {
    if (!isAuthorized) return;
    setIsRefreshing(true);
    void Haptics.selectionAsync();
    void loadChannels(true);
    if (activeChannelKeyRef.current) {
      void loadMessagesForChannel(activeChannelKeyRef.current, false);
    }
  }, [isAuthorized, loadChannels, loadMessagesForChannel]);

  const handleBack = useCallback((): void => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(responder)/incidents');
    }
  }, []);

  const renderChannelTypeIcon = (
    channelType: MessageChannelType,
    color: string
  ): React.ReactElement => {
    if (channelType === 'CommandAll') return <Radio size={14} color={color} />;
    if (channelType === 'UnitChannel') return <Users size={14} color={color} />;
    if (channelType === 'Direct') return <User size={14} color={color} />;
    return <ShieldAlert size={14} color={color} />;
  };

  const renderMessageItem = useCallback(
    ({ item }: ListRenderItemInfo<ResponderMessageDto>): React.ReactElement => {
      const isOwn = item.senderId === session?.userId;
      const unitColor = resolveUnitBadgeColor(item.senderUnit);

      return (
        <View
          style={[
            styles.messageRow,
            isOwn ? styles.messageRowOwn : styles.messageRowColleague,
          ]}
        >
          <View
            style={[
              styles.messageBubble,
              isOwn ? styles.bubbleOwn : styles.bubbleColleague,
              { maxWidth: layout.isTablet ? '72%' : '86%' },
            ]}
          >
            <View style={styles.messageMetaRow}>
              <Text
                style={[
                  styles.senderName,
                  isOwn ? styles.senderNameOwn : styles.senderNameColleague,
                  { fontSize: layout.fluidXs },
                ]}
                numberOfLines={1}
              >
                {isOwn ? 'You' : item.senderName}
              </Text>
              <View
                style={[
                  styles.unitChip,
                  {
                    backgroundColor: isOwn
                      ? WEB_LAYOUT_COLORS.resqGlassBgElevated
                      : unitColor,
                  },
                ]}
              >
                <Text style={styles.unitChipText} numberOfLines={1}>
                  {(item.senderUnit || 'UNIT').toUpperCase()}
                </Text>
              </View>
              <Text
                style={[
                  styles.timestampText,
                  isOwn ? styles.timestampOwn : styles.timestampColleague,
                ]}
              >
                {formatMessageTimestamp(item.createdAtUtc)}
              </Text>
            </View>

            <Text
              style={[
                styles.messageBody,
                isOwn ? styles.messageBodyOwn : styles.messageBodyColleague,
                { fontSize: layout.fluidSm },
              ]}
            >
              {item.body}
            </Text>
          </View>
        </View>
      );
    },
    [layout.fluidSm, layout.fluidXs, layout.isTablet, session?.userId]
  );

  if (!isSessionLoading && !isAuthorized) {
    return (
      <SafeAreaView style={styles.safeRoot} edges={['top']}>
        <TacticalHeader
          title="RESPONDER COMMS"
          subtitle="Restricted Tactical Channel"
          rightElement={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back"
              onPress={handleBack}
              style={({ pressed }) => [styles.headerIconBtn, pressed && styles.pressed]}
            >
              <ArrowLeft size={18} color={COLORS.textOnDark} />
            </Pressable>
          }
        />
        <View style={[styles.restrictedContainer, { padding: layout.fluidPad }]}>
          <ClayCard variant="ivory" style={styles.restrictedCard}>
            <View style={styles.restrictedIconCircle}>
              <Lock size={26} color={COLORS.ivoryCard} />
            </View>
            <Text style={[styles.restrictedTitle, { fontSize: layout.fluidTitle }]}>
              Responder Access Required
            </Text>
            <Text style={[styles.restrictedBody, { fontSize: layout.fluidSm }]}>
              Responder-to-Responder tactical messaging is restricted to verified RHU, BFP
              Fire, PNP Police, and LDRRMO personnel. Civilian accounts cannot access
              inter-agency comms channels.
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Return to previous screen"
              onPress={handleBack}
              style={({ pressed }) => [styles.restrictedBtn, pressed && styles.pressed]}
            >
              <ArrowLeft size={16} color={COLORS.ivoryCard} />
              <Text style={styles.restrictedBtnText}>Go Back</Text>
            </Pressable>
          </ClayCard>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeRoot} edges={['top']}>
      <TacticalHeader
        title="RESPONDER COMMS"
        subtitle={`${agency} Tactical Messaging`}
        rightElement={
          <View style={styles.headerActions}>
            <View
              style={[
                styles.connectionBadge,
                signalrConnected ? styles.connectionBadgeLive : styles.connectionBadgePoll,
              ]}
            >
              {signalrConnected ? (
                <Wifi size={12} color={COLORS.success} />
              ) : (
                <WifiOff size={12} color={COLORS.warning} />
              )}
              <Text
                style={[
                  styles.connectionBadgeText,
                  { color: signalrConnected ? COLORS.success : COLORS.warning },
                ]}
              >
                {signalrConnected ? 'LIVE' : '12S'}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Refresh channels and messages"
              onPress={handleManualRefresh}
              style={({ pressed }) => [styles.headerIconBtn, pressed && styles.pressed]}
            >
              <RefreshCw size={18} color={COLORS.textOnDark} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Back to dashboard"
              onPress={handleBack}
              style={({ pressed }) => [styles.headerIconBtn, pressed && styles.pressed]}
            >
              <ArrowLeft size={18} color={COLORS.textOnDark} />
            </Pressable>
          </View>
        }
      />

      <KeyboardAvoidingView
        style={styles.flexOne}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        <View
          style={[
            styles.contentShell,
            {
              maxWidth: layout.contentMaxWidth,
              paddingHorizontal: layout.fluidPad,
            },
          ]}
        >
          {/* Channel Group Filter Strip */}
          <View style={styles.groupBarWrap}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.groupBarContent}
            >
              {CHANNEL_GROUPS.map((grp) => {
                const active = groupFilter === grp.key;
                const unread = groupUnreadCounts[grp.key] ?? 0;
                return (
                  <Pressable
                    key={grp.key}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setGroupFilter(grp.key);
                    }}
                    style={({ pressed }) => [
                      styles.groupChip,
                      active && styles.groupChipActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text
                      style={[
                        styles.groupChipText,
                        active && styles.groupChipTextActive,
                        { fontSize: layout.fluidXs },
                      ]}
                      numberOfLines={1}
                    >
                      {grp.label}
                    </Text>
                    {unread > 0 ? (
                      <View
                        style={[
                          styles.unreadPill,
                          active && styles.unreadPillOnActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.unreadPillText,
                            active && styles.unreadPillTextOnActive,
                          ]}
                        >
                          {unread > 99 ? '99+' : String(unread)}
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          {/* Horizontal Channel Selector Pills */}
          <View style={styles.channelStripWrap}>
            {isLoadingChannels ? (
              <View style={styles.channelLoaderRow}>
                <ActivityIndicator size="small" color={COLORS.primary} />
                <Text style={styles.channelLoaderText}>Loading tactical channels...</Text>
              </View>
            ) : visibleChannels.length === 0 ? (
              <View style={styles.channelEmptyRow}>
                <Hash size={14} color={COLORS.textMutedOnDark} />
                <Text style={styles.channelLoaderText}>
                  No channels in this category yet.
                </Text>
              </View>
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.channelStripContent}
              >
                {visibleChannels.map((ch) => {
                  const selected =
                    ch.channelKey.toLowerCase() === activeChannelKey.toLowerCase();
                  const iconColor = selected ? COLORS.cherry : COLORS.textMutedOnDark;
                  return (
                    <Pressable
                      key={ch.channelKey}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      onPress={() => handleSelectChannel(ch)}
                      style={({ pressed }) => [
                        styles.channelPill,
                        selected && styles.channelPillSelected,
                        pressed && styles.pressed,
                      ]}
                    >
                      {renderChannelTypeIcon(ch.channelType, iconColor)}
                      <Text
                        style={[
                          styles.channelPillTitle,
                          selected && styles.channelPillTitleSelected,
                          { fontSize: layout.fluidXs },
                        ]}
                        numberOfLines={1}
                      >
                        {ch.title}
                      </Text>
                      {ch.unreadCount > 0 ? (
                        <View
                          style={[
                            styles.unreadPill,
                            selected && styles.unreadPillOnActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.unreadPillText,
                              selected && styles.unreadPillTextOnActive,
                            ]}
                          >
                            {ch.unreadCount > 99 ? '99+' : String(ch.unreadCount)}
                          </Text>
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </View>

          {/* Active Channel Banner */}
          {activeChannel ? (
            <View style={styles.activeChannelBanner}>
              <View style={styles.activeChannelTextCol}>
                <View style={styles.activeChannelTitleRow}>
                  {renderChannelTypeIcon(activeChannel.channelType, COLORS.ivoryCard)}
                  <Text
                    style={[styles.activeChannelTitle, { fontSize: layout.fluidSm }]}
                    numberOfLines={1}
                  >
                    {activeChannel.title}
                  </Text>
                </View>
                <Text style={styles.activeChannelSubtitle} numberOfLines={1}>
                  {activeChannel.subtitle}
                </Text>
              </View>
              <View style={styles.channelTypeBadge}>
                <Text style={styles.channelTypeBadgeText}>
                  {resolveChannelGroupBadgeLabel(activeChannel.channelType)}
                </Text>
              </View>
            </View>
          ) : null}

          {loadError ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{loadError}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={handleManualRefresh}
                style={({ pressed }) => [styles.retryChip, pressed && styles.pressed]}
              >
                <Text style={styles.retryChipText}>Retry</Text>
              </Pressable>
            </View>
          ) : null}

          {/* Messages List */}
          <View style={styles.messagesArea}>
            {isLoadingMessages ? (
              <View style={styles.centerState}>
                <ActivityIndicator size="large" color={COLORS.primary} />
                <Text style={styles.centerStateText}>Syncing channel feed...</Text>
              </View>
            ) : (
              <FlatList
                ref={flatListRef}
                data={messages}
                keyExtractor={(item) => item.id}
                renderItem={renderMessageItem}
                contentContainerStyle={[
                  styles.messagesListContent,
                  messages.length === 0 && styles.messagesListEmpty,
                ]}
                onRefresh={handleManualRefresh}
                refreshing={isRefreshing}
                ListHeaderComponent={
                  hasMore ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Load earlier messages"
                      disabled={isLoadingEarlier}
                      onPress={() => void handleLoadEarlier()}
                      style={({ pressed }) => [
                        styles.loadEarlierBtn,
                        pressed && styles.pressed,
                      ]}
                    >
                      {isLoadingEarlier ? (
                        <ActivityIndicator size="small" color={COLORS.ivoryCard} />
                      ) : (
                        <Text style={styles.loadEarlierText}>Load earlier messages</Text>
                      )}
                    </Pressable>
                  ) : undefined
                }
                ListEmptyComponent={
                  <ClayCard variant="ivory" style={styles.emptyCard}>
                    <MessageSquare size={28} color={COLORS.cherry} />
                    <Text style={[styles.emptyTitle, { fontSize: layout.fluidTitle }]}>
                      No messages yet
                    </Text>
                    <Text style={[styles.emptySub, { fontSize: layout.fluidSm }]}>
                      Send a tactical update to coordinate with responders on{' '}
                      {activeChannel?.title || 'this channel'}.
                    </Text>
                  </ClayCard>
                }
              />
            )}
          </View>

          {/* Send Error Banner */}
          {sendError ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText} numberOfLines={2}>
                {sendError}
              </Text>
            </View>
          ) : null}

          {/* Composer Bar */}
          <View style={styles.composerBar}>
            <TextInput
              value={draftText}
              onChangeText={handleDraftChange}
              placeholder={
                activeChannel
                  ? `Message ${activeChannel.title}...`
                  : 'Select a channel to message...'
              }
              placeholderTextColor={COLORS.ivorySubtleInk}
              multiline
              maxLength={MAX_BODY_CHARS}
              editable={Boolean(activeChannelKey) && !isSending}
              style={[styles.composerInput, { fontSize: layout.fluidSm }]}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send message"
              disabled={
                !activeChannelKey || draftText.trim().length === 0 || isSending
              }
              onPress={() => void handleSend()}
              style={({ pressed }) => [
                styles.sendBtn,
                (!activeChannelKey || draftText.trim().length === 0 || isSending) &&
                  styles.sendBtnDisabled,
                pressed && styles.pressed,
              ]}
            >
              {isSending ? (
                <ActivityIndicator size="small" color={COLORS.ivoryCard} />
              ) : (
                <Send size={18} color={COLORS.ivoryCard} />
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeRoot: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  flexOne: {
    flex: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  headerIconBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surfaceBright,
    alignItems: 'center',
    justifyContent: 'center',
  },
  connectionBadge: {
    minHeight: 30,
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
  },
  connectionBadgeLive: {
    backgroundColor: WEB_LAYOUT_COLORS.resqGlassBgElevated,
    borderColor: COLORS.success,
  },
  connectionBadgePoll: {
    backgroundColor: WEB_LAYOUT_COLORS.resqGlassBgElevated,
    borderColor: COLORS.warning,
  },
  connectionBadgeText: {
    fontSize: 10.5,
    fontWeight: '900',
    fontFamily: 'monospace',
    letterSpacing: 0.4,
  },
  contentShell: {
    flex: 1,
    width: '100%',
    alignSelf: 'center',
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.sm,
    gap: SPACING.xs + 2,
  },
  groupBarWrap: {
    flexShrink: 0,
  },
  groupBarContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingVertical: 2,
  },
  groupChip: {
    minHeight: TOUCH_MIN - 4,
    paddingHorizontal: SPACING.sm + 4,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surfaceContainer,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.resqGlassBorderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  groupChipActive: {
    backgroundColor: COLORS.ivoryCard,
    borderColor: COLORS.ivoryCard,
  },
  groupChipText: {
    fontWeight: '800',
    color: COLORS.textOnDark,
  },
  groupChipTextActive: {
    color: COLORS.cherry,
  },
  channelStripWrap: {
    flexShrink: 0,
  },
  channelStripContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    paddingVertical: 2,
  },
  channelLoaderRow: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  channelEmptyRow: {
    minHeight: TOUCH_MIN,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  channelLoaderText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMutedOnDark,
  },
  channelPill: {
    minHeight: TOUCH_MIN,
    maxWidth: 220,
    paddingHorizontal: SPACING.sm + 4,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.resqGlassBorderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  channelPillSelected: {
    backgroundColor: COLORS.ivoryCard,
    borderColor: COLORS.ivoryCard,
  },
  channelPillTitle: {
    fontWeight: '800',
    color: COLORS.textOnDark,
    flexShrink: 1,
  },
  channelPillTitleSelected: {
    color: COLORS.cherry,
  },
  unreadPill: {
    minWidth: 20,
    height: 20,
    borderRadius: RADII.full,
    paddingHorizontal: 5,
    backgroundColor: COLORS.warning,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadPillOnActive: {
    backgroundColor: COLORS.cherry,
  },
  unreadPillText: {
    fontSize: 10,
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  unreadPillTextOnActive: {
    color: COLORS.ivoryCard,
  },
  activeChannelBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.sm + 4,
    paddingVertical: SPACING.xs + 4,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceLowest,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.resqGlassBorder,
  },
  activeChannelTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  activeChannelTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  activeChannelTitle: {
    fontWeight: '900',
    color: COLORS.textOnDark,
    flexShrink: 1,
  },
  activeChannelSubtitle: {
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.textMutedOnDark,
  },
  channelTypeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.resqGlassBorderStrong,
  },
  channelTypeBadgeText: {
    fontSize: 9.5,
    fontWeight: '900',
    fontFamily: 'monospace',
    color: COLORS.textMutedOnDark,
    letterSpacing: 0.4,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADII.md,
    backgroundColor: COLORS.errorContainer,
    borderWidth: 1,
    borderColor: COLORS.error,
  },
  errorBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.onError,
  },
  retryChip: {
    minHeight: 32,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.ivoryCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryChipText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: COLORS.cherry,
  },
  messagesArea: {
    flex: 1,
    minHeight: 160,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
  },
  centerStateText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textMutedOnDark,
  },
  messagesListContent: {
    paddingVertical: SPACING.xs,
    gap: SPACING.sm,
  },
  messagesListEmpty: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  loadEarlierBtn: {
    alignSelf: 'center',
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.md,
    marginBottom: SPACING.xs,
    borderRadius: RADII.full,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: WEB_LAYOUT_COLORS.resqGlassBorderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadEarlierText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ivoryCard,
  },
  messageRow: {
    width: '100%',
    flexDirection: 'row',
  },
  messageRowOwn: {
    justifyContent: 'flex-end',
  },
  messageRowColleague: {
    justifyContent: 'flex-start',
  },
  messageBubble: {
    borderRadius: RADII.lg,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    gap: 4,
    borderWidth: 1,
  },
  bubbleOwn: {
    backgroundColor: COLORS.surfaceBright,
    borderColor: WEB_LAYOUT_COLORS.resqGlassBorderStrong,
    borderBottomRightRadius: RADII.sm - 2,
  },
  bubbleColleague: {
    backgroundColor: COLORS.ivoryCard,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
    borderBottomLeftRadius: RADII.sm - 2,
  },
  messageMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  senderName: {
    fontWeight: '900',
    flexShrink: 1,
  },
  senderNameOwn: {
    color: COLORS.ivoryCard,
  },
  senderNameColleague: {
    color: COLORS.cherry,
  },
  unitChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  unitChipText: {
    fontSize: 9.5,
    fontWeight: '900',
    fontFamily: 'monospace',
    color: COLORS.ivoryCard,
    letterSpacing: 0.3,
  },
  timestampText: {
    fontSize: 10.5,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  timestampOwn: {
    color: COLORS.textMutedOnDark,
  },
  timestampColleague: {
    color: COLORS.ivorySubtleInk,
  },
  messageBody: {
    lineHeight: 20,
    fontWeight: '600',
  },
  messageBodyOwn: {
    color: COLORS.ivoryCard,
  },
  messageBodyColleague: {
    color: COLORS.ivoryInk,
  },
  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs + 2,
    paddingVertical: SPACING.xl,
  },
  emptyTitle: {
    fontWeight: '900',
    color: COLORS.ivoryInk,
    textAlign: 'center',
  },
  emptySub: {
    color: COLORS.ivorySubtleInk,
    textAlign: 'center',
    lineHeight: 19,
  },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: SPACING.xs + 2,
    padding: SPACING.xs + 2,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 1.5,
    borderColor: WEB_LAYOUT_COLORS.tacticalCardBorder,
  },
  composerInput: {
    flex: 1,
    minHeight: TOUCH_MIN,
    maxHeight: 112,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs + 4,
    color: COLORS.ivoryInk,
    fontWeight: '600',
  },
  sendBtn: {
    minWidth: TOUCH_MIN,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.cherry,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.45,
  },
  restrictedContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  restrictedCard: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    gap: SPACING.sm,
    paddingVertical: SPACING.xl,
  },
  restrictedIconCircle: {
    width: 56,
    height: 56,
    borderRadius: RADII.full,
    backgroundColor: COLORS.cherry,
    alignItems: 'center',
    justifyContent: 'center',
  },
  restrictedTitle: {
    fontWeight: '900',
    color: COLORS.ivoryInk,
    textAlign: 'center',
  },
  restrictedBody: {
    color: COLORS.ivorySubtleInk,
    textAlign: 'center',
    lineHeight: 20,
  },
  restrictedBtn: {
    marginTop: SPACING.xs,
    minHeight: TOUCH_MIN,
    paddingHorizontal: SPACING.lg,
    borderRadius: RADII.md,
    backgroundColor: COLORS.cherry,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  restrictedBtnText: {
    fontSize: 13,
    fontWeight: '900',
    color: COLORS.ivoryCard,
  },
  pressed: {
    opacity: 0.8,
  },
});

export default ResponderMessagesScreen;
