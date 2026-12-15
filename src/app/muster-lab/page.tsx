import { Suspense } from 'react';
import MusterLab from './MusterLab';

export const metadata = {
  title: 'The Muster of Isengard — Middle-earth WebGPU',
  description:
    'A quarter of a million animated soldiers drawn up below the Tower of Orthanc inside a unified WebGPU Middle-earth.',
};

export default function MusterPage() {
  return (
    <Suspense>
      <MusterLab />
    </Suspense>
  );
}
