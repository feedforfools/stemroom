import AppBar from '@/features/ui/AppBar';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AppBar />
      <main className="access">{children}</main>
    </>
  );
}
