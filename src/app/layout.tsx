import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';

const uiSans = localFont({
  src: './font-assets/Exo2-wght.ttf',
  weight: '100 900',
  display: 'swap',
  variable: '--font-ui-sans',
});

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
    <html lang="en" className={`w-full h-full ${uiSans.variable}`}>
      <body className="w-full h-full m-0 p-0 bg-[#05070a] text-[#efe8d8] overflow-hidden antialiased">
        {children}
      </body>
    </html>
  );
}
