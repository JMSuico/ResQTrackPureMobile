// [Layer: Mobile/Theme]
// Official Cherry & Warm Ivory Stitch design tokens mirrored from Web LayoutStyles & LayoutBars.
// Zero emojis. Strict TypeScript constants.

export const WEB_LAYOUT_COLORS = {
  // LayoutStyles/index.css (:root)
  resqCherry: '#670626',
  resqCherryDeep: '#4A041A',
  resqCherrySidebar: '#400014',
  resqIvory: '#F7F1EA',
  resqCream: '#FAF5EE',
  resqMutedCherry: '#A83B4D',
  resqBeige: '#E9D9D0',
  resqInkOnIvory: '#2B010E',
  resqInkOnCherry: '#F7F1EA',
  resqBlushOnCherry: '#FFD9DD',

  // LayoutStyles/index.css (Glass & hover tokens)
  resqGlassBg: 'rgba(74, 4, 26, 0.82)',
  resqGlassBgElevated: 'rgba(64, 0, 20, 0.90)',
  resqGlassBgSoft: 'rgba(103, 6, 38, 0.72)',
  resqGlassBorder: 'rgba(255, 217, 221, 0.18)',
  resqGlassBorderStrong: 'rgba(255, 217, 221, 0.28)',
  resqCherryHover: '#7D0A30',
  resqCherryContainer: '#5A0520',
  resqCherryLow: '#52051D',

  // LayoutStyles/PartLayout.css (.tactical-card / .tactical-glass)
  tacticalCardBorder: '#D8C2B8',
  tacticalGlassBorder: 'rgba(255, 217, 221, 0.20)',

  // LayoutBars/Header.tsx & ProfileFloatingModalCard
  ivorySubtleInk: '#7A4E59',
  actionGreen: '#10B981',
  statusPending: '#F59E0B',

  // LayoutBars/Sidebar.tsx & LayoutBars/ResponderLayout.tsx
  sidebarShellBg: '#400014',
  sidebarActivePillBg: '#F7F1EA',
  sidebarActivePillInk: '#670626',
  responderHudBg: '#4A041A',

  // Modal backdrops & light semantic pill/well tokens (Header, UnitIncidentsFeed, ProfileFloatingModalCard, MyReportsHistory)
  modalBackdropSoft: 'rgba(59, 23, 34, 0.45)',
  modalBackdropDeep: 'rgba(43, 2, 16, 0.75)',
  lightAmberBg: '#FEF3C7',
  lightAmberBorder: '#F59E0B',
  lightAmberInk: '#78350F',
  lightSuccessBg: '#DCFCE7',
  lightSuccessBorder: '#10B981',
  lightSuccessInk: '#065F46',
  lightMintBg: '#ECFDF5',
  lightMintBorder: '#A7F3D0',
  lightSkyBg: '#E0F2FE',
  lightSkyBorder: '#38BDF8',
  lightSkyInk: '#0C4A6E',
  lightRoseBg: '#FFE4E6',
  lightRoseSoftBg: '#FFF5F4',
  lightRoseBorder: '#FECACA',
  lightRoseInk: '#991B1B',
  lightIndigoBg: '#E0E7FF',
  lightIndigoBorder: '#818CF8',
  lightIndigoInk: '#312E81',
  ivoryInputBorder: '#D5BEB3',
  ivoryHeadingInk: '#670626',

  // HeatmapChart intensity tiers
  heatmapCellEmpty: '#E9D9D0',
  heatmapCellTier1: '#D1FAE5',
  heatmapCellTier2: '#FDE68A',
  heatmapCellTier3: '#F97316',
  heatmapCellTier4: '#E11D48',
  heatmapCellTier5: '#670626',
} as const;

export const COLORS = {
  background: '#4A041A',
  surfaceLowest: '#400014',
  surfaceDim: '#4A041A',
  surfaceLow: '#52051D',
  surface: '#670626',
  surfaceContainer: '#5A0520',
  surfaceBright: '#7D0A30',
  surfaceVariant: '#670626',
  surfaceHigh: '#7D0A30',
  surfaceHighest: '#A83B4D',

  ivoryCard: '#F7F1EA',
  ivoryCream: '#FAF5EE',
  ivoryWell: '#E9D9D0',
  ivoryBeige: '#D8C2B8',
  ivoryInk: '#2B010E',
  ivorySubtleInk: '#7A4E59',

  primary: '#F7F1EA',
  primaryContainer: '#670626',
  onPrimary: '#670626',
  onPrimaryContainer: '#FFD9DD',

  secondary: '#FFD9DD',
  secondaryContainer: '#A83B4D',

  tertiary: '#F4C088',
  tertiaryContainer: '#5F3F19',
  onTertiary: '#452B00',

  error: '#FFB4AB',
  errorContainer: '#991B1B',
  onError: '#FFFFFF',

  success: '#10B981',
  successDark: '#065F46',
  warning: '#F59E0B',
  warningDark: '#92400E',

  textOnDark: '#F7F1EA',
  textMutedOnDark: '#FFD9DD',
  outline: '#A83B4D',
  outlineVariant: 'rgba(255, 217, 221, 0.22)',

  agencyRhu: '#0284C7',
  agencyRhuLight: '#38BDF8',
  agencyFire: '#EA580C',
  agencyFireLight: '#F97316',
  agencyPnp: '#1D4ED8',
  agencyPnpLight: '#3B82F6',

  cherry: '#670626',
  cherryDeep: '#4A041A',
  cherrySidebar: '#400014',
  mutedCherry: '#A83B4D',
  blushOnCherry: '#FFD9DD',
  glassBorder: 'rgba(255, 217, 221, 0.20)',
  glassBorderStrong: 'rgba(255, 217, 221, 0.30)',

  // Glass & modal backdrop tokens
  resqGlassBg: 'rgba(74, 4, 26, 0.82)',
  resqGlassBgElevated: 'rgba(64, 0, 20, 0.90)',
  resqGlassBgSoft: 'rgba(103, 6, 38, 0.72)',
  modalBackdropSoft: 'rgba(59, 23, 34, 0.45)',
  modalBackdropDeep: 'rgba(43, 2, 16, 0.75)',

  // Light semantic pill & well tint tokens
  lightAmberBg: '#FEF3C7',
  lightAmberBorder: '#F59E0B',
  lightAmberInk: '#78350F',
  lightSuccessBg: '#DCFCE7',
  lightSuccessBorder: '#10B981',
  lightSuccessInk: '#065F46',
  lightMintBg: '#ECFDF5',
  lightMintBorder: '#A7F3D0',
  lightSkyBg: '#E0F2FE',
  lightSkyBorder: '#38BDF8',
  lightSkyInk: '#0C4A6E',
  lightRoseBg: '#FFE4E6',
  lightRoseSoftBg: '#FFF5F4',
  lightRoseBorder: '#FECACA',
  lightRoseInk: '#991B1B',
  lightIndigoBg: '#E0E7FF',
  lightIndigoBorder: '#818CF8',
  lightIndigoInk: '#312E81',
  ivoryInputBorder: '#D5BEB3',
  ivoryHeadingInk: '#670626',

  // HeatmapChart intensity tiers
  heatmapCellEmpty: '#E9D9D0',
  heatmapCellTier1: '#D1FAE5',
  heatmapCellTier2: '#FDE68A',
  heatmapCellTier3: '#F97316',
  heatmapCellTier4: '#E11D48',
  heatmapCellTier5: '#670626',
} as const;

export const RADII = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 9999,
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 14,
  lg: 20,
  xl: 28,
} as const;

export const TOUCH_MIN = 44 as const;
