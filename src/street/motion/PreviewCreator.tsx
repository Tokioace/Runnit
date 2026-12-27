import { api } from '../api';
import Creator, { type OutfitBackup } from './Creator';
import type { Identity } from './settings';

const preview: OutfitBackup = {
  target: 'Testkonto',
  description: 'Die Sicherung gilt bis zum Neustart des Testservers.',
  transfer: (action, look, signal) =>
    api('outfit.' + action, action === 'save' ? { look } : {}, signal),
};

export default function PreviewCreator(props: Identity) {
  return <Creator {...props} service={preview}/>;
}
