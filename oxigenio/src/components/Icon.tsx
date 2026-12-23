import {
  Activity, ArrowLeft, ArrowLeftRight, Building2, Camera, ChartColumn, Check, CircleHelp,
  Cylinder, Eye, EyeOff, Gauge, HeartPulse, House, Lock, LogIn, LogOut, Menu, Package,
  Settings, Shield, ShieldCheck, TriangleAlert, Truck, User, Users, X, ChevronRight,
  CalendarDays, Search, type LucideIcon,
} from "lucide-react";

const icons: Record<string, LucideIcon> = {
  home: House, cylinder: Cylinder, truck: Truck, swap: ArrowLeftRight, users: Users,
  gauge: Gauge, chart: ChartColumn, shield: Shield, shieldCheck: ShieldCheck, user: User,
  lock: Lock, eye: Eye, eyeOff: EyeOff, login: LogIn, logout: LogOut, help: CircleHelp,
  heart: HeartPulse, menu: Menu, x: X, alert: TriangleAlert, check: Check, settings: Settings,
  building: Building2, box: Package, activity: Activity, camera: Camera, arrowLeft: ArrowLeft,
  next: ChevronRight, calendar: CalendarDays, search: Search,
};

export function Icon({ name, className = "h-5 w-5" }: { name: string; className?: string }) {
  const Symbol = icons[name];
  return Symbol ? <Symbol aria-hidden="true" className={className} strokeWidth={1.85} /> : null;
}
