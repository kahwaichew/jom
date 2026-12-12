import { Bookmark, Briefcase, Compass, User } from "lucide-react";

export const NAV_ITEMS = [
  { href: "/trips", label: "Trips", icon: Briefcase },
  { href: "/saved", label: "Saved", icon: Bookmark },
  { href: "/explore", label: "Explore", icon: Compass },
  { href: "/me", label: "Me", icon: User },
] as const;
