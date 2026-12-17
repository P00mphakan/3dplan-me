import {
  createElement,
  Lock,
  LockOpen,
  LayoutGrid,
  Info,
  SlidersHorizontal,
  X,
  Plus,
  CloudUpload,
  RotateCcw,
  RefreshCw,
  Copy,
  Trash2,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  ArrowRight,
  Save,
  Download,
  History,
  Sparkles,
  Sun,
  Moon,
  Box,
  Eye,
  EyeOff,
  Cpu,
  Columns3,
  RectangleHorizontal,
  DoorOpen,
  Building2,
  Map,
  Image as ImageIcon,
  Images,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Cloud,
  Camera,
  Undo2,
  Redo2,
  Magnet,
  Tag,
  Link,
  Pin,
  Printer,
  Bookmark,
  Users,
  ArrowLeftRight,
  Minimize2,
  Maximize2,
  Check,
  Pencil,
  FileUp,
} from 'lucide';

const ICON_MAP = {
  lock: Lock,
  'lock-open': LockOpen,
  'layout-grid': LayoutGrid,
  info: Info,
  'sliders-horizontal': SlidersHorizontal,
  x: X,
  plus: Plus,
  'cloud-upload': CloudUpload,
  'rotate-ccw': RotateCcw,
  'refresh-cw': RefreshCw,
  copy: Copy,
  'trash-2': Trash2,
  'arrow-left': ArrowLeft,
  'arrow-up': ArrowUp,
  'arrow-down': ArrowDown,
  'arrow-right': ArrowRight,
  save: Save,
  download: Download,
  history: History,
  sparkles: Sparkles,
  sun: Sun,
  moon: Moon,
  box: Box,
  eye: Eye,
  'eye-off': EyeOff,
  cpu: Cpu,
  'columns-3': Columns3,
  'rectangle-horizontal': RectangleHorizontal,
  'door-open': DoorOpen,
  'building-2': Building2,
  map: Map,
  image: ImageIcon,
  images: Images,
  'check-circle-2': CheckCircle2,
  'alert-circle': AlertCircle,
  'alert-triangle': AlertTriangle,
  cloud: Cloud,
  camera: Camera,
  'undo-2': Undo2,
  'redo-2': Redo2,
  magnet: Magnet,
  tag: Tag,
  link: Link,
  pin: Pin,
  printer: Printer,
  bookmark: Bookmark,
  users: Users,
  'arrow-left-right': ArrowLeftRight,
  'minimize-2': Minimize2,
  'maximize-2': Maximize2,
  check: Check,
  pencil: Pencil,
  'file-up': FileUp,
};

export function createLucideIcon(name, size = 18, strokeWidth = 2) {
  const def = ICON_MAP[name];
  if (!def) return null;
  const svg = createElement(def, {
    width: size,
    height: size,
    'stroke-width': strokeWidth,
    'aria-hidden': 'true',
  });
  return svg;
}

export function hydrateLucideIcons(root = document) {
  root.querySelectorAll('[data-lucide]').forEach((el) => {
    const name = el.getAttribute('data-lucide');
    const size = Number(el.getAttribute('data-size') || 18);
    const sw = Number(el.getAttribute('data-stroke') || 2);
    const svg = createLucideIcon(name, size, sw);
    if (!svg) return;
    // Preserve extra classes & hidden state on the placeholder span/i
    for (const cls of el.classList) {
      svg.classList.add(cls);
    }
    if (el.hasAttribute('hidden')) {
      svg.setAttribute('hidden', '');
    }
    el.replaceWith(svg);
  });
}
