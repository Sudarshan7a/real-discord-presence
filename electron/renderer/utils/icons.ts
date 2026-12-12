import {
  Activity,
  AlertTriangle,
  Check,
  ChevronRight,
  Command,
  Copy,
  createElement,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  Gamepad2,
  type IconNode,
  Moon,
  Pause,
  Pencil,
  Pin,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide';

export const ICONS = {
  Activity,
  AlertTriangle,
  Check,
  ChevronRight,
  Command,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  Gamepad2,
  Moon,
  Pause,
  Pencil,
  Pin,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} as const;

export function makeIcon(iconNode: IconNode, size = 15, className = 'ui-icon'): SVGElement {
  return createElement(iconNode, {
    width: size,
    height: size,
    'stroke-width': 1.75,
    class: className,
    'aria-hidden': 'true',
  });
}

export function renderIconButtonContent(
  btn: HTMLElement,
  iconNode: IconNode,
  label?: string,
  size = 15
): void {
  btn.textContent = '';
  btn.appendChild(makeIcon(iconNode, size));
  if (label) {
    const span = document.createElement('span');
    span.textContent = label;
    btn.appendChild(span);
  }
}
