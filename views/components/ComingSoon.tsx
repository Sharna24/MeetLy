import { NavItem } from '../../controllers/client/routes/navItems';

// A temporary page. Replace it with the real page when you build that feature.
export default function ComingSoon({ item }: { item: NavItem }) {
  return (
    <div className="panel center empty-state">
      <div className="empty-icon"><item.icon /></div>
      <h1>{item.label}</h1>
      <p className="muted">{item.description}</p>
      <span className="badge gray">Coming soon · plan feature {item.features}</span>
    </div>
  );
}
