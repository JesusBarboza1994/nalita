import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center bg-muted p-4">
      <div className="w-full max-w-sm rounded-brand border border-border bg-surface p-6 sm:p-8">
        <p className="text-xl font-extrabold tracking-tight">
          <span className="text-primary">nalita</span>
          <span className="text-secondary">3d</span> <span className="text-sm font-semibold text-muted-foreground">admin</span>
        </p>
        <h1 className="mt-4 text-lg font-bold">Iniciar sesión</h1>
        <LoginForm />
      </div>
    </main>
  );
}
