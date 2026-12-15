import { Suspense } from 'react';
import MusterLab from './muster-lab/MusterLab';

export default function HomePage() {
  return (
    <Suspense>
      <MusterLab />
    </Suspense>
  );
}
