// One list that drives BOTH the sidebar menu and the page routes.
// To add a new page to the app, add one entry here.

import type { IconName } from '../components/Icon';

// A smaller option shown under a sidebar item (e.g. Ghost Mode under User Privacy).
export interface NavChild {
  path: string;
  label: string;
  icon: IconName;
}

export interface NavItem {
  path: string;          // the address, e.g. "/routine"
  label: string;         // the text in the menu
  icon: IconName;        // SVG icon shown in the menu
  description: string;   // what this page will do (shown on the placeholder page)
  features?: string;     // which feature numbers from the project plan live here
  placeholder?: boolean;
  children?: NavChild[]; // indented options inside this section
}

export const navItems: NavItem[] = [
  { path: '/', label: 'Home', icon: 'home', description: 'See which friends are free right now and in your free slots.', features: '5' },
  { path: '/routine', label: 'Routine', icon: 'calendar', description: 'Build your weekly routine and see your free time.', features: '1, 2', placeholder: true },
  { path: '/friends', label: 'Friends', icon: 'users', description: 'Search people, send and accept friend requests.', features: '3' },
  { path: '/faculty', label: 'Faculty', icon: 'graduation-cap', description: 'See which faculty members are free, and in which room.', features: '6', placeholder: true },
  { path: '/together', label: 'Find a time', icon: 'search', description: 'Find when you and several friends are all free.', features: '5' },
  { path: '/pokes', label: 'Pokes', icon: 'mail', description: 'Send hangout pokes, and accept, reject or suggest another time.', features: '7, 8' },
  { path: '/chat', label: 'Chat', icon: 'comment', description: 'Chat with your friends in real time.', features: '9', placeholder: true },
  { path: '/feed', label: 'Feed', icon: 'camera', description: 'Share posts and instants with your friends.', features: '10, 17' },
  { path: '/notifications', label: 'Notifications', icon: 'bell', description: 'Friend requests, poke replies, messages and alerts.', features: '12' },
  { path: '/notices', label: 'Noticeboard', icon: 'megaphone', description: 'Read notices from admins.' },
  {
    path: '/privacy',
    label: 'User Privacy',
    icon: 'lock',
    description: 'Control your privacy and visibility on Meetly.',
    children: [
      { path: '/privacy/ghost-mode', label: 'Ghost Mode', icon: 'ghost' },
      { path: '/privacy/blocked-users', label: 'Blocked users', icon: 'ban' },
      { path: '/privacy/routine-sharing', label: 'Routine sharing', icon: 'calendar' },
    ],
  },
  { path: '/profile', label: 'Profile', icon: 'smile', description: 'Your profile and settings.', features: '11' },
];
