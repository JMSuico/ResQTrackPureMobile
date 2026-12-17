// [Layer: Components/Tactical]
// TriageVitalsGrid.tsx -- 2x2 Warm Ivory clay vitals stepper grid (Pulse, BP, SpO2, GCS) for field triage.
// Universal arrow lambdas (=>). Strict TypeScript (zero any). Zero emojis. >= 44dp touch targets.

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Activity,
  Brain,
  HeartPulse,
  Minus,
  Plus,
  RotateCcw,
  Wind,
} from 'lucide-react-native';
import { ClayCard } from '@/components/ui/ClayCard';
import { useResponsiveLayout } from '@/theme/responsive';
import { COLORS, RADII, SPACING, TOUCH_MIN } from '@/theme/tokens';

export interface TriageVitals {
  pulseBpm: number;
  systolicBp: number;
  diastolicBp: number;
  spo2Pct: number;
  gcsTotal: number;
}

export const DEFAULT_TRIAGE_VITALS: TriageVitals = {
  pulseBpm: 88,
  systolicBp: 120,
  diastolicBp: 80,
  spo2Pct: 98,
  gcsTotal: 15,
};

export interface TriageVitalsGridProps {
  vitals: TriageVitals;
  onChange: (next: TriageVitals) => void;
  onReset?: () => void;
}

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

export const TriageVitalsGrid = ({
  vitals,
  onChange,
  onReset,
}: TriageVitalsGridProps): React.ReactElement => {
  const layout = useResponsiveLayout();
  const pulseAlert = vitals.pulseBpm < 50 || vitals.pulseBpm > 120;
  const bpAlert = vitals.systolicBp < 90 || vitals.systolicBp > 160;
  const spo2Alert = vitals.spo2Pct < 92;
  const gcsAlert = vitals.gcsTotal <= 8;

  const columnCount = layout.isCompactPhone ? 1 : layout.gridColumns >= 3 ? 4 : 2;
  const tileLayoutStyle =
    columnCount === 1
      ? styles.vitalTileFull
      : columnCount === 4
        ? styles.vitalTileQuad
        : styles.vitalTileHalf;

  const adjustPulse = (delta: number): void => {
    onChange({
      ...vitals,
      pulseBpm: clamp(vitals.pulseBpm + delta, 0, 240),
    });
  };

  const adjustBp = (deltaSys: number, deltaDia: number): void => {
    onChange({
      ...vitals,
      systolicBp: clamp(vitals.systolicBp + deltaSys, 40, 250),
      diastolicBp: clamp(vitals.diastolicBp + deltaDia, 20, 160),
    });
  };

  const adjustSpo2 = (delta: number): void => {
    onChange({
      ...vitals,
      spo2Pct: clamp(vitals.spo2Pct + delta, 50, 100),
    });
  };

  const adjustGcs = (delta: number): void => {
    onChange({
      ...vitals,
      gcsTotal: clamp(vitals.gcsTotal + delta, 3, 15),
    });
  };

  const vitalTiles = [
    {
      key: 'pulse',
      label: 'PULSE RATE',
      value: `${vitals.pulseBpm}`,
      unit: ' bpm',
      alert: pulseAlert,
      icon: (
        <HeartPulse
          size={16}
          color={pulseAlert ? COLORS.errorContainer : COLORS.surfaceHigh}
        />
      ),
      decLabel: 'Decrease pulse rate',
      incLabel: 'Increase pulse rate',
      onDec: (): void => adjustPulse(-2),
      onInc: (): void => adjustPulse(2),
    },
    {
      key: 'bp',
      label: 'BLOOD PRESSURE',
      value: `${vitals.systolicBp}/${vitals.diastolicBp}`,
      unit: ' mmHg',
      alert: bpAlert,
      icon: (
        <Activity
          size={16}
          color={bpAlert ? COLORS.errorContainer : COLORS.surfaceHigh}
        />
      ),
      decLabel: 'Decrease blood pressure',
      incLabel: 'Increase blood pressure',
      onDec: (): void => adjustBp(-5, -5),
      onInc: (): void => adjustBp(5, 5),
    },
    {
      key: 'spo2',
      label: 'SpO2 SAT',
      value: `${vitals.spo2Pct}`,
      unit: ' %',
      alert: spo2Alert,
      icon: (
        <Wind
          size={16}
          color={spo2Alert ? COLORS.errorContainer : COLORS.agencyRhu}
        />
      ),
      decLabel: 'Decrease SpO2',
      incLabel: 'Increase SpO2',
      onDec: (): void => adjustSpo2(-1),
      onInc: (): void => adjustSpo2(1),
    },
    {
      key: 'gcs',
      label: 'GCS TOTAL',
      value: `${vitals.gcsTotal}`,
      unit: ' /15',
      alert: gcsAlert,
      icon: (
        <Brain
          size={16}
          color={gcsAlert ? COLORS.errorContainer : COLORS.surfaceHigh}
        />
      ),
      decLabel: 'Decrease GCS score',
      incLabel: 'Increase GCS score',
      onDec: (): void => adjustGcs(-1),
      onInc: (): void => adjustGcs(1),
    },
  ] as const;

  return (
    <View style={[styles.container, { gap: layout.fluidGap }]}>
      <View style={[styles.headerRow, { gap: layout.fluidGap }]}>
        <Text style={[styles.sectionHeading, { fontSize: layout.fluidXs }]} numberOfLines={1}>
          FIELD VITALS TELEMETRY
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => (onReset ? onReset() : onChange(DEFAULT_TRIAGE_VITALS))}
          style={({ pressed }) => [
            styles.resetBtn,
            { minHeight: layout.touchMin, minWidth: layout.touchMin },
            pressed && styles.pressed,
          ]}
        >
          <RotateCcw size={14} color={COLORS.primary} />
          <Text style={[styles.resetText, { fontSize: layout.fluidXs }]}>RESET</Text>
        </Pressable>
      </View>

      <View style={[styles.gridWrap, { gap: layout.fluidGap }]}>
        {vitalTiles.map((tile) => (
          <ClayCard
            key={tile.key}
            variant="ivory"
            style={[
              styles.vitalTile,
              tileLayoutStyle,
              { padding: layout.fluidPad, gap: layout.fluidGap },
              tile.alert && styles.alertTile,
            ]}
          >
            <View style={styles.tileTop}>
              {tile.icon}
              <Text style={[styles.tileLabel, { fontSize: layout.fluidXs }]} numberOfLines={1}>
                {tile.label}
              </Text>
            </View>
            <Text
              style={[
                styles.tileValue,
                { fontSize: layout.fluidHeader },
                tile.alert && styles.alertValue,
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {tile.value}
              <Text style={[styles.tileUnit, { fontSize: layout.fluidSm }]}>{tile.unit}</Text>
            </Text>
            <View style={[styles.stepperRow, { gap: layout.fluidGap }]}>
              <Pressable
                accessibilityLabel={tile.decLabel}
                accessibilityRole="button"
                onPress={tile.onDec}
                style={({ pressed }) => [
                  styles.stepperBtn,
                  { minHeight: layout.touchMin },
                  pressed && styles.pressed,
                ]}
              >
                <Minus size={18} color={COLORS.ivoryInk} />
              </Pressable>
              <Pressable
                accessibilityLabel={tile.incLabel}
                accessibilityRole="button"
                onPress={tile.onInc}
                style={({ pressed }) => [
                  styles.stepperBtnPrimary,
                  { minHeight: layout.touchMin },
                  pressed && styles.pressed,
                ]}
              >
                <Plus size={18} color={COLORS.ivoryCard} />
              </Pressable>
            </View>
          </ClayCard>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: SPACING.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
  },
  sectionHeading: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    color: COLORS.textMutedOnDark,
  },
  resetBtn: {
    minHeight: TOUCH_MIN,
    minWidth: TOUCH_MIN,
    paddingHorizontal: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  resetText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primary,
  },
  gridWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  vitalTile: {
    minWidth: 0,
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    borderWidth: 1.5,
    borderColor: COLORS.ivoryBeige,
    gap: SPACING.sm,
  },
  vitalTileFull: {
    width: '100%',
  },
  vitalTileHalf: {
    flexBasis: '47%',
    flexGrow: 1,
  },
  vitalTileQuad: {
    flexBasis: '22%',
    flexGrow: 1,
  },
  alertTile: {
    borderColor: COLORS.errorContainer,
    backgroundColor: COLORS.lightRoseSoftBg,
  },
  tileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
    gap: 6,
  },
  tileLabel: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ivorySubtleInk,
    letterSpacing: 0.4,
  },
  tileValue: {
    fontSize: 22,
    fontWeight: '900',
    color: COLORS.ivoryInk,
  },
  alertValue: {
    color: COLORS.errorContainer,
  },
  tileUnit: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ivorySubtleInk,
  },
  stepperRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  stepperBtn: {
    flex: 1,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.ivoryWell,
    borderWidth: 1,
    borderColor: COLORS.ivoryBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnPrimary: {
    flex: 1,
    minHeight: TOUCH_MIN,
    borderRadius: RADII.md,
    backgroundColor: COLORS.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.78,
  },
});

export default TriageVitalsGrid;
