"use client";

import { useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, ArrowRight, Phone } from "lucide-react";
import toast from "react-hot-toast";
import { createClient } from "@/lib/supabase";
import { signupSchema, type SignupFormData } from "@/utils/validators";

export default function SignupPage() {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  // useRef prevents double-submits even during React async state updates
  const submittingRef = useRef(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SignupFormData>({
    resolver: zodResolver(signupSchema),
  });

  const onSubmit = async (data: SignupFormData) => {
    // Guard against double-submits
    if (submittingRef.current) return;
    submittingRef.current = true;
    setIsLoading(true);

    try {
      // Check env vars are available before attempting signup
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

      if (!supabaseUrl || !supabaseKey) {
        toast.error(
          "App is not configured correctly. Missing Supabase environment variables. Check Vercel settings."
        );
        return;
      }

      const supabase = createClient();

      const { data: authData, error } = await supabase.auth.signUp({
        email: data.email,
        password: data.password,
        options: {
          data: { phone: data.phone },
          emailRedirectTo: `${window.location.origin}/onboarding`,
        },
      });

      if (error) {
        // Show the real Supabase error message
        toast.error(error.message);
        return;
      }

      if (authData.user) {
        toast.success("Account created! Redirecting...");
        router.push("/onboarding");
      } else {
        // Supabase returned no user and no error — email confirmation likely required
        toast.success("Check your email to confirm your account, then log in.");
        router.push("/login");
      }
    } catch (err: unknown) {
      // Show the real error, not a generic message
      const message = err instanceof Error ? err.message : String(err);
      console.error("[signup] Error:", message);
      toast.error(`Error: ${message}`);
    } finally {
      submittingRef.current = false;
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface flex flex-col">
      <div className="p-6">
        <Link href="/" className="font-display text-xl font-bold text-brand-green">
          Aso<span className="text-brand-gold">Link</span>
        </Link>
      </div>

      <div className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md">
          <div className="text-center mb-8">
            <h1 className="font-display text-3xl font-bold text-text">Create your account</h1>
            <p className="text-text-muted mt-2">Start collecting Aso-Ebi payments today</p>
          </div>

          <div className="card p-8">
            <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5" noValidate>
              <div>
                <label className="block text-sm font-medium text-text mb-1.5">Email address</label>
                <input
                  {...register("email")}
                  type="email"
                  placeholder="you@email.com"
                  autoComplete="email"
                  className="input-base"
                />
                {errors.email && <p className="text-red-500 text-xs mt-1">{errors.email.message}</p>}
              </div>

              <div>
                <label className="block text-sm font-medium text-text mb-1.5">
                  <Phone size={14} className="inline mr-1" />
                  Phone number
                </label>
                <input
                  {...register("phone")}
                  type="tel"
                  placeholder="08012345678"
                  autoComplete="tel"
                  className="input-base"
                />
                {errors.phone && <p className="text-red-500 text-xs mt-1">{errors.phone.message}</p>}
              </div>

              <div>
                <label className="block text-sm font-medium text-text mb-1.5">Password</label>
                <div className="relative">
                  <input
                    {...register("password")}
                    type={showPassword ? "text" : "password"}
                    placeholder="Min. 8 characters"
                    autoComplete="new-password"
                    className="input-base pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-text-muted hover:text-text"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {errors.password && <p className="text-red-500 text-xs mt-1">{errors.password.message}</p>}
              </div>

              <div>
                <label className="block text-sm font-medium text-text mb-1.5">Confirm password</label>
                <input
                  {...register("confirmPassword")}
                  type={showPassword ? "text" : "password"}
                  placeholder="Repeat your password"
                  autoComplete="new-password"
                  className="input-base"
                />
                {errors.confirmPassword && (
                  <p className="text-red-500 text-xs mt-1">{errors.confirmPassword.message}</p>
                )}
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="btn-primary flex items-center justify-center gap-2 mt-2"
              >
                {isLoading ? (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    Creating account...
                  </span>
                ) : (
                  <>Create account <ArrowRight size={18} /></>
                )}
              </button>

              <p className="text-xs text-text-muted text-center">
                By signing up, you agree to our{" "}
                <Link href="/terms" className="text-brand-green hover:underline">Terms</Link> and{" "}
                <Link href="/privacy" className="text-brand-green hover:underline">Privacy Policy</Link>.
              </p>
            </form>
          </div>

          <p className="text-center text-text-muted mt-6">
            Already have an account?{" "}
            <Link href="/login" className="text-brand-green font-medium hover:underline">
              Log in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
