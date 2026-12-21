// One list that drives BOTH the sidebar menu and the page routes.
// To add a new page to the app, add one entry here.
import {
  Ban,
  Bell,
  CalendarCheck,
  CalendarDays,
  CalendarSearch,
  CircleUserRound,
  Ghost,
  GraduationCap,
  HandHeart,
  PartyPopper,
  House,
  Images,
  LucideIcon,
  Megaphone,
  MessageCircle,
  ShieldCheck,
  Users,
  ShieldAlert,
  MapPin,
} from 'lucide-react';

// A smaller option shown under a sidebar item (e.g. Ghost Mode under User Privacy).
export interface NavChild {
  path: string;
  label: string;
  icon: LucideIcon;
}

export interface NavItem {
  path: string;          // the address, e.g. "/routine"
  label: string;         // the text in the menu
  icon: LucideIcon;      // icon shown in the menu
  description: string;   // what this page will do (shown on the placeholder page)
  features?: string;     // which feature numbers from the project plan live here
  placeholder?: boolean;
  section?: string;      // a small heading shown in the menu above this item
  children?: NavChild[]; // indented options inside this section
}

export const navItems: NavItem[] = [
  { path: '/', label: 'Home', icon: House, description: 'See which friends are free right now and in your free slots.', features: '5' },
  { path: '/routine', label: 'Routine', icon: CalendarDays, section: 'Plan', description: 'Build your weekly routine and see your free time.', features: '1, 2', placeholder: true },
  { path: '/together', label: 'Find a time', icon: CalendarSearch, description: 'Find when you and several friends are all free.', features: '5' },
  { path: '/faculty', label: 'Faculty', icon: GraduationCap, description: 'See which faculty members are free, and in which room.', features: '6' },
  { path: '/friends', label: 'Friends', icon: Users, section: 'Social', description: 'Search people, send and accept friend requests.', features: '3' },
  { path: '/pokes', label: 'Pokes', icon: HandHeart, description: 'Send hangout pokes, and accept, reject or suggest another time.', features: '7, 8' },
  { path: '/group-pokes', label: 'Group pokes', icon: PartyPopper, description: 'Poke several friends at once and see who can come.', features: '18' },
  { path: '/chat', label: 'Chat', icon: MessageCircle, description: 'Chat with your friends in real time.', features: '9', placeholder: true },
  { path: '/feed', label: 'Feed', icon: Images, description: 'Share posts and instants with your friends.', features: '10, 17' },
  { path: '/notifications', label: 'Notifications', icon: Bell, section: 'Updates', description: 'Friend requests, poke replies, messages and alerts.', features: '12' },
  { path: '/notices', label: 'Noticeboard', icon: Megaphone, description: 'Read notices from admins.' },
  { path: '/notices', label: 'Noticeboard', icon: Megaphone, description: 'Read notices from admins.' },
  { path: '/sos', label: 'SOS', icon: ShieldAlert, section: 'Safety', description: 'Alert your trusted friends in an emergency.', features: '14' },
  
  {
    path: '/privacy',
    label: 'User Privacy',
    icon: ShieldCheck,
    section: 'Account',
    description: 'Control your privacy and visibility on Meetly.',
    children: [
      { path: '/privacy/ghost-mode', label: 'Ghost Mode', icon: Ghost },
      { path: '/privacy/blocked-users', label: 'Blocked users', icon: Ban },
      { path: '/privacy/routine-sharing', label: 'Routine sharing', icon: CalendarCheck },
      { path: '/privacy/routine-sharing', label: 'Routine sharing', icon: CalendarCheck },
      { path: '/privacy/safety', label: 'Safety & location', icon: MapPin },
    ],
  },
  { path: '/profile', label: 'Profile', icon: CircleUserRound, description: 'Your profile and settings.', features: '11' },
];
