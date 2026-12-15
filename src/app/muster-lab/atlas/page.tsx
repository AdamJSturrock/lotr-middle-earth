import MusterWorld from '../MusterWorld';

export const metadata = {
  title: 'Middle-earth Atlas',
  description: 'Explore the mountains, rivers and forests of Middle-earth and follow the road from Isengard to Helm’s Deep.',
  robots: { index: false, follow: false },
};

export default function AtlasPage() {
  return <MusterWorld />;
}
