import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import 'leaflet/dist/leaflet.css';
import { AuthProvider } from '@/lib/auth';
import { ToastProvider } from '@/components/ui/Toast';
import { Navbar } from '@/components/layout/Navbar';
import { Footer } from '@/components/layout/Footer';
import { UrjaAssistant } from '@/components/assistant/UrjaAssistant';
import 'react-image-crop/dist/ReactCrop.css';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'EnergiaHub — See, Act, Together',
  description: 'Community renewable energy awareness and management portal (SDG 7, 11, 13).',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${inter.className} flex min-h-screen flex-col`}>
        <AuthProvider>
          <ToastProvider>
            <Navbar />
            <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8">{children}</main>
            <Footer />
            <UrjaAssistant />
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
