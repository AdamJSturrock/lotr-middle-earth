import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Middle-earth — Isengard & The Muster of Saruman (WebGPU)',
  description:
    'Explore a unified cinema-scale WebGPU Middle-earth from HD Isengard and the Tower of Orthanc to Helm’s Deep, Minas Tirith, Osgiliath, Mount Doom, and Barad-dûr.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="w-full h-full">
      <body className="w-full h-full m-0 p-0 bg-[#05070a] text-[#efe8d8] overflow-hidden antialiased">
        {children}
      </body>
    </html>
  );
}
