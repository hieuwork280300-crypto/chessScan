// Icon — lucide-style line icons (1.5px stroke), ported to react-native-svg.
// Matches the prototype's icon set. Color via `color` prop (default ink).

import Svg, { Circle, Line, Path, Polygon, Rect } from 'react-native-svg';
import { C } from '@/constants/colors';

export type IconName =
  | 'settings' | 'camera' | 'scan' | 'sheet' | 'x' | 'chevronLeft' | 'chevronRight'
  | 'chevronDown' | 'arrowRight' | 'sun' | 'moon' | 'bookmark' | 'share' | 'retry'
  | 'play' | 'pause' | 'skipBack' | 'skipForward' | 'info' | 'search' | 'image'
  | 'fileText' | 'alertCircle' | 'trash' | 'download' | 'fileDown' | 'arrowUpDown'
  | 'check' | 'pencil' | 'rotate' | 'mirror' | 'eraser' | 'externalLink' | 'maximize'
  | 'sparkles' | 'sprout' | 'bookOpen' | 'trendingUp' | 'crown' | 'globe' | 'grid'
  | 'trophy' | 'users' | 'puzzle' | 'monitor' | 'target' | 'unlock' | 'bell' | 'star' | 'clock';

interface Props {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  color?: string;
}

// Each icon is a function returning svg child elements. Key defaults to the path data
// so single-element arrays still satisfy React's unique-key requirement.
const P = (d: string, key?: string | number) => <Path key={key ?? d} d={d} />;

const ICONS: Record<IconName, () => React.ReactNode> = {
  settings: () => [
    <Path key="g" d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />,
    <Circle key="c" cx={12} cy={12} r={3} />,
  ],
  camera: () => [
    <Path key="p" d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />,
    <Circle key="c" cx={12} cy={13} r={3} />,
  ],
  scan: () => [
    P('M3 7V5a2 2 0 0 1 2-2h2', 1), P('M17 3h2a2 2 0 0 1 2 2v2', 2),
    P('M21 17v2a2 2 0 0 1-2 2h-2', 3), P('M7 21H5a2 2 0 0 1-2-2v-2', 4), P('M7 12h10', 5),
  ],
  sheet: () => [
    P('M15 12h-5', 1), P('M15 8h-5', 2), P('M19 17V5a2 2 0 0 0-2-2H4', 3),
    P('M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3', 4),
  ],
  x: () => [P('M18 6 6 18', 1), P('m6 6 12 12', 2)],
  chevronLeft: () => [P('m15 18-6-6 6-6')],
  chevronRight: () => [P('m9 18 6-6-6-6')],
  chevronDown: () => [P('m6 9 6 6 6-6')],
  arrowRight: () => [P('M5 12h14', 1), P('m12 5 7 7-7 7', 2)],
  sun: () => [
    <Circle key="c" cx={12} cy={12} r={4} />,
    P('M12 2v2', 1), P('M12 20v2', 2), P('m4.93 4.93 1.41 1.41', 3), P('m17.66 17.66 1.41 1.41', 4),
    P('M2 12h2', 5), P('M20 12h2', 6), P('m6.34 17.66-1.41 1.41', 7), P('m19.07 4.93-1.41 1.41', 8),
  ],
  moon: () => [P('M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z')],
  bookmark: () => [P('m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z')],
  share: () => [
    <Circle key="c1" cx={18} cy={5} r={3} />, <Circle key="c2" cx={6} cy={12} r={3} />,
    <Circle key="c3" cx={18} cy={19} r={3} />, P('m8.59 13.51 6.83 3.98', 1), P('m15.41 6.51-6.82 3.98', 2),
  ],
  retry: () => [P('M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', 1), P('M3 3v5h5', 2)],
  play: () => [<Polygon key="p" points="6 3 20 12 6 21 6 3" />],
  pause: () => [<Rect key="r1" x={6} y={4} width={4} height={16} rx={1} />, <Rect key="r2" x={14} y={4} width={4} height={16} rx={1} />],
  skipBack: () => [<Polygon key="p" points="19 20 9 12 19 4 19 20" />, <Line key="l" x1={5} x2={5} y1={19} y2={5} />],
  skipForward: () => [<Polygon key="p" points="5 4 15 12 5 20 5 4" />, <Line key="l" x1={19} x2={19} y1={5} y2={19} />],
  info: () => [<Circle key="c" cx={12} cy={12} r={10} />, P('M12 16v-4', 1), P('M12 8h.01', 2)],
  search: () => [<Circle key="c" cx={11} cy={11} r={8} />, P('m21 21-4.3-4.3', 1)],
  image: () => [
    <Rect key="r" width={18} height={18} x={3} y={3} rx={2} ry={2} />,
    <Circle key="c" cx={9} cy={9} r={2} />, P('m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21', 1),
  ],
  fileText: () => [
    P('M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z', 1), P('M14 2v4a2 2 0 0 0 2 2h4', 2),
    P('M10 9H8', 3), P('M16 13H8', 4), P('M16 17H8', 5),
  ],
  alertCircle: () => [<Circle key="c" cx={12} cy={12} r={10} />, P('M12 8v4', 1), P('M12 16h.01', 2)],
  trash: () => [P('M3 6h18', 1), P('M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2', 2)],
  download: () => [P('M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 1), P('M7 10l5 5 5-5', 2), P('M12 15V3', 3)],
  fileDown: () => [
    P('M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z', 1), P('M14 2v4a2 2 0 0 0 2 2h4', 2),
    P('M12 18v-6', 3), P('m9 15 3 3 3-3', 4),
  ],
  arrowUpDown: () => [P('m21 16-4 4-4-4', 1), P('M17 20V4', 2), P('m3 8 4-4 4 4', 3), P('M7 4v16', 4)],
  check: () => [P('M20 6 9 17l-5-5')],
  pencil: () => [P('M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z', 1), P('m15 5 4 4', 2)],
  rotate: () => [P('M21 12a9 9 0 1 1-9-9 9.75 9.75 0 0 1 6.74 2.74L21 8', 1), P('M21 3v5h-5', 2)],
  // flip-horizontal: two brackets facing each other across a dashed centre line = left/right mirror.
  mirror: () => [
    P('M8 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3', 1),
    P('M16 3h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-3', 2),
    P('M12 2v2', 3), P('M12 8v2', 4), P('M12 14v2', 5), P('M12 20v2', 6),
  ],
  eraser: () => [
    P('m7 21-4.3-4.3a1 1 0 0 1 0-1.4l9.6-9.6a1 1 0 0 1 1.4 0l4.3 4.3a1 1 0 0 1 0 1.4L13 21', 1),
    P('M22 21H7', 2), P('m5 11 9 9', 3),
  ],
  externalLink: () => [
    P('M15 3h6v6', 1), P('M10 14 21 3', 2),
    P('M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6', 3),
  ],
  maximize: () => [
    P('M8 3H5a2 2 0 0 0-2 2v3', 1), P('M21 8V5a2 2 0 0 0-2-2h-3', 2),
    P('M3 16v3a2 2 0 0 0 2 2h3', 3), P('M16 21h3a2 2 0 0 0 2-2v-3', 4),
  ],
  sparkles: () => [
    P('M9.94 14.06A2 2 0 0 0 8.5 12.62l-5.14-1.32a.5.5 0 0 1 0-.96L8.5 9.02A2 2 0 0 0 9.94 7.58l1.32-5.14a.5.5 0 0 1 .96 0l1.32 5.14A2 2 0 0 0 15 9.02l5.14 1.32a.5.5 0 0 1 0 .96L15 12.62a2 2 0 0 0-1.44 1.44l-1.32 5.14a.5.5 0 0 1-.96 0z', 1),
    P('M20 3v4', 2), P('M22 5h-4', 3), P('M4 17v2', 4), P('M5 18H3', 5),
  ],
  sprout: () => [
    P('M7 20h10', 1), P('M10 20c5.5-2.5.8-6.4 3-10', 2),
    P('M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z', 3),
    P('M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z', 4),
  ],
  bookOpen: () => [
    P('M12 7v14', 1),
    P('M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z', 2),
  ],
  trendingUp: () => [P('M16 7h6v6', 1), P('m22 7-8.5 8.5-5-5L2 17', 2)],
  crown: () => [
    P('M11.56 3.27a.5.5 0 0 1 .88 0l3.34 5.6a1 1 0 0 0 1.52.3l3.78-3.67a.5.5 0 0 1 .8.52l-2.84 10.25a1 1 0 0 1-.95.73H5.81a1 1 0 0 1-.96-.73L2.02 6.02a.5.5 0 0 1 .8-.52l4.27 3.66a1 1 0 0 0 1.52-.3z', 1),
    P('M5 21h14', 2),
  ],
  globe: () => [
    <Circle key="c" cx={12} cy={12} r={10} />,
    P('M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20', 1), P('M2 12h20', 2),
  ],
  grid: () => [
    <Rect key="r1" width={7} height={7} x={3} y={3} rx={1} />, <Rect key="r2" width={7} height={7} x={14} y={3} rx={1} />,
    <Rect key="r3" width={7} height={7} x={14} y={14} rx={1} />, <Rect key="r4" width={7} height={7} x={3} y={14} rx={1} />,
  ],
  trophy: () => [
    P('M6 9H4.5a2.5 2.5 0 0 1 0-5H6', 1), P('M18 9h1.5a2.5 2.5 0 0 0 0-5H18', 2), P('M4 22h16', 3),
    P('M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22', 4),
    P('M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22', 5),
    P('M18 2H6v7a6 6 0 0 0 12 0V2Z', 6),
  ],
  users: () => [
    P('M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', 1), <Circle key="c" cx={9} cy={7} r={4} />,
    P('M22 21v-2a4 4 0 0 0-3-3.87', 2), P('M16 3.13a4 4 0 0 1 0 7.75', 3),
  ],
  puzzle: () => [
    P('M19.44 7.85c-.05.32.06.65.29.88l1.57 1.57c.47.47.7 1.09.7 1.7s-.23 1.23-.7 1.7l-1.61 1.61a.98.98 0 0 1-.84.28c-.47-.07-.8-.48-.97-.93a2.5 2.5 0 1 0-3.21 3.22c.45.16.85.5.92.97a.98.98 0 0 1-.27.84l-1.61 1.61c-.47.47-1.09.7-1.71.7s-1.23-.23-1.7-.7l-1.57-1.57a1.03 1.03 0 0 0-.88-.29c-.49.07-.84.5-1.02.97a2.5 2.5 0 1 1-3.24-3.24c.46-.18.9-.53.97-1.02a1.03 1.03 0 0 0-.29-.88l-1.57-1.57A2.4 2.4 0 0 1 2 12c0-.62.24-1.23.71-1.7l1.52-1.53c.24-.24.58-.35.92-.3.51.08.88.53 1.07 1.01a2.5 2.5 0 1 0 3.26-3.26c-.48-.2-.93-.56-1.01-1.07-.05-.34.06-.68.3-.92l1.53-1.52A2.4 2.4 0 0 1 12 2c.62 0 1.23.24 1.7.71l1.57 1.57c.23.23.56.34.88.29.49-.07.84-.5 1.02-.97a2.5 2.5 0 1 1 3.24 3.24c-.46.18-.9.53-.97 1.02Z'),
  ],
  monitor: () => [<Rect key="r" width={20} height={14} x={2} y={3} rx={2} />, P('M8 21h8', 1), P('M12 17v4', 2)],
  target: () => [<Circle key="c1" cx={12} cy={12} r={10} />, <Circle key="c2" cx={12} cy={12} r={6} />, <Circle key="c3" cx={12} cy={12} r={2} />],
  unlock: () => [<Rect key="r" width={18} height={11} x={3} y={11} rx={2} ry={2} />, P('M7 11V7a5 5 0 0 1 9.9-1', 1)],
  bell: () => [
    P('M10.27 21a2 2 0 0 0 3.46 0', 1),
    P('M3.26 15.33A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.67C19.41 13.96 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.41 5.96-2.74 7.33', 2),
  ],
  star: () => [<Polygon key="p" points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />],
  clock: () => [<Circle key="c" cx={12} cy={12} r={10} />, P('M12 6v6l4 2', 1)],
};

export function Icon({ name, size = 24, strokeWidth = 1.5, color = C.ink }: Props) {
  const render = ICONS[name];
  if (!render) return null;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" color={color}
      stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {render()}
    </Svg>
  );
}
