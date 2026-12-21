import { Link } from 'react-router-dom';
import { Users } from 'lucide-react';
import IncomingSos from '../components/IncomingSos';
import SosButton from '../components/SosButton';

export default function Sos() {
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>SOS</h1>
          <p className="page-sub">Alert your trusted friends in an emergency.</p>
        </div>
      </div>
      <IncomingSos />
      <SosButton />
      <div className="link-row">
        <Link to="/privacy/safety" className="btn secondary"><Users size={16} /> Manage trusted friends</Link>
      </div>
    </div>
  );
}