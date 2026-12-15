export const ROUTES = {
  home: "/",
  today: "/today",
  calendar: "/calendar",
  timer: "/timer",
  login: "/login",
  signup: "/signup",
} as const;

export interface NavItem {
  label: string;
  href: string;
}

export const PRIMARY_NAV_ITEMS: readonly NavItem[] = [
  { label: "Today", href: ROUTES.today },
  { label: "Calendar", href: ROUTES.calendar },
  { label: "Timer", href: ROUTES.timer },
];
