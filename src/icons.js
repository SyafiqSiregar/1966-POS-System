import {
  createIcons,
  AlertCircle, AlertTriangle, ArrowLeft, ArrowRight, ArrowRightLeft,
  Banknote, BarChart3, Bell, Bluetooth, Building2,
  Calculator, Calendar, CalendarCheck, CalendarClock, CalendarRange, Camera,
  Check, CheckCircle, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight,
  ClipboardCheck, Clock, Coffee, Coins, CreditCard,
  Download, Edit2, Edit3, Eye, EyeOff,
  FileDown, FileSpreadsheet, FileText, History, Info,
  KeyRound, Layers, LayoutDashboard, Lock, LogOut,
  Menu, Minus, Package, Pencil, Percent, Plus, Printer,
  QrCode, Receipt, RefreshCw, RotateCcw,
  Search, SearchX, ShieldCheck, ShoppingBag, Sliders, StickyNote, Sun,
  Tag, Trash2, TrendingUp, Trophy, Upload,
  User, UserCheck, UserPlus, Users, Utensils, Wallet, X
} from 'lucide';

const APP_ICONS = {
  AlertCircle, AlertTriangle, ArrowLeft, ArrowRight, ArrowRightLeft,
  Banknote, BarChart3, Bell, Bluetooth, Building2,
  Calculator, Calendar, CalendarCheck, CalendarClock, CalendarRange, Camera,
  Check, CheckCircle, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight,
  ClipboardCheck, Clock, Coffee, Coins, CreditCard,
  Download, Edit2, Edit3, Eye, EyeOff,
  FileDown, FileSpreadsheet, FileText, History, Info,
  KeyRound, Layers, LayoutDashboard, Lock, LogOut,
  Menu, Minus, Package, Pencil, Percent, Plus, Printer,
  QrCode, Receipt, RefreshCw, RotateCcw,
  Search, SearchX, ShieldCheck, ShoppingBag, Sliders, StickyNote, Sun,
  Tag, Trash2, TrendingUp, Trophy, Upload,
  User, UserCheck, UserPlus, Users, Utensils, Wallet, X
};

let rafPending = false;

function runCreateIcons() {
  rafPending = false;
  if (!document.querySelector('i[data-lucide]')) return;
  createIcons({ icons: APP_ICONS });
}

export function refreshIcons(immediate = false) {
  if (!document.querySelector('i[data-lucide]')) return;
  if (immediate) {
    rafPending = false;
    createIcons({ icons: APP_ICONS });
    return;
  }
  if (rafPending) return;
  rafPending = true;
  requestAnimationFrame(runCreateIcons);
}

// Kompatibel 100% dengan seluruh pemanggilan lucide.createIcons() tanpa CDN eksternal
export const lucide = {
  createIcons: () => refreshIcons(false)
};

if (typeof window !== 'undefined') {
  window.lucide = lucide;
}
