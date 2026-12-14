import { useState, useEffect } from "react";
import { Switch, Route, Redirect, useLocation } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useAuth } from "@/hooks/useAuth";
import { AmbientBackground } from "@/components/AmbientBackground";
import { BottomNav } from "@/components/BottomNav";
import { LevelUpModal, useLevelUpDetection } from "@/components/LevelUpModal";
import { WeatherEffects, useMoodWeather } from "@/components/WeatherEffects";
import { Loader2, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { motion, AnimatePresence } from "framer-motion";
import { FloatingParticles } from "@/components/FloatingParticles";
import { SoundToggle } from "@/components/SoundToggle";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { OnboardingProvider } from "@/components/OnboardingTour";
import { FeedbackButton } from "@/components/FeedbackButton";
import type { UserProgress } from "@shared/schema";
import { supabase } from "@/lib/supabase";

import Landing from "@/pages/Landing";
import Login from "@/pages/Login";
import PracticeHub from "@/pages/PracticeHub";
import JourneyHub from "@/pages/JourneyHub";
import Profile from "@/pages/Profile";
import Settings from "@/pages/Settings";
import Practice from "@/pages/Practice";
import Progress from "@/pages/Progress";
import Subscribe from "@/pages/Subscribe";
import CalmMode from "@/pages/CalmMode";
import FAQ from "@/pages/FAQ";
import Privacy from "@/pages/Privacy";
import ToneJourney from "@/pages/ToneJourney";
import NotFound from "@/pages/not-found";
import VoiceSettings from "@/FutureFeatures/pages/VoiceSettings";
import AdminFeedback from "@/pages/AdminFeedback";

const pageTransition = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -8 },
  transition: { duration: 0.25, ease: [0.25, 0.46, 0.45, 0.94] },
};

function AnimatedRoutes() {
  const [location] = useLocation();

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={location}
        initial={pageTransition.initial}
        animate={pageTransition.animate}
        exit={pageTransition.exit}
        transition={pageTransition.transition}
        className="min-h-full"
      >
        <Switch location={location}>
          {/* Main tab hubs */}
          <Route path="/app" component={PracticeHub} />
          <Route path="/" component={PracticeHub} />
          <Route path="/journey" component={JourneyHub} />
          <Route path="/story"><Redirect to="/journey" replace /></Route>
          <Route path="/challenges"><Redirect to="/journey" replace /></Route>
          <Route path="/profile" component={Profile} />
          
          {/* Practice sub-routes */}
          <Route path="/practice" component={Practice} />
          <Route path="/practice/quick" component={Practice} />
          
          {/* Journey sub-routes */}
          <Route path="/progress" component={Progress} />
          <Route path="/tone-journey" component={ToneJourney} />
          
          {/* Wellness sub-routes */}
          <Route path="/calm" component={CalmMode} />
          
          {/* Profile sub-routes */}
          <Route path="/settings" component={Settings} />
          <Route path="/subscribe" component={Subscribe} />
          <Route path="/voice" component={VoiceSettings} />
          
          {/* Public pages accessible when logged in */}
          <Route path="/faq" component={FAQ} />
          <Route path="/privacy" component={Privacy} />
          <Route path="/admin/feedback" component={AdminFeedback} />
          
          <Route component={NotFound} />
        </Switch>
      </motion.div>
    </AnimatePresence>
  );
}

function AuthenticatedApp() {
  const { data: progress } = useQuery<UserProgress>({
    queryKey: ["/api/progress"],
  });

  const { showModal, leveledUpTo, handleClose } = useLevelUpDetection(progress?.level ?? undefined);
  const { weatherEffect, intensity } = useMoodWeather();
  const [isSigningOut, setIsSigningOut] = useState(false);

  const handleLogout = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      await supabase?.auth.signOut();
    } finally {
      window.location.href = "/";
    }
  };

  return (
    <OnboardingProvider>
      <div className="min-h-screen bg-background relative">
        <AmbientBackground />
        <WeatherEffects weatherType={weatherEffect} intensity={intensity} />
        <FloatingParticles count={15} className="z-0" />
        <div className="fixed top-4 right-4 z-50 flex items-center gap-2">
          <SoundToggle />
          <Button
            size="icon"
            variant="ghost"
            className="text-muted-foreground hover:text-foreground"
            onClick={handleLogout}
            disabled={isSigningOut}
            data-testid="button-exit"
          >
            <LogOut className="w-5 h-5" />
          </Button>
        </div>
        <main className="relative z-10">
          <AnimatedRoutes />
        </main>
        <BottomNav />
        <FeedbackButton />
        <LevelUpModal 
          isOpen={showModal} 
          onClose={handleClose} 
          newLevel={leveledUpTo}
        />
      </div>
    </OnboardingProvider>
  );
}

function UnauthenticatedApp() {
  const [location] = useLocation();
  
  return (
    <div className="min-h-screen bg-background relative">
      <AmbientBackground loadCosmetics={false} />
      <main className="relative z-10">
        <AnimatePresence mode="wait" onExitComplete={() => window.scrollTo(0, 0)}>
          <motion.div
            key={location}
            initial={pageTransition.initial}
            animate={pageTransition.animate}
            exit={pageTransition.exit}
            transition={pageTransition.transition}
          >
            <Switch location={location}>
              <Route path="/login" component={Login} />
              <Route path="/faq" component={FAQ} />
              <Route path="/privacy" component={Privacy} />
              <Route component={Landing} />
            </Switch>
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}

function LoadingScreen() {
  console.log("LoadingScreen rendering - checking stack...");
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="text-center" style={{ color: "white" }}>
        <Loader2 className="w-12 h-12 animate-spin text-primary mx-auto mb-4" />
        <p className="text-muted-foreground">Loading Mirror Play...</p>
        <p style={{ fontSize: "12px", marginTop: "20px", color: "#888" }}>Rendering from top-level gate</p>
      </div>
    </div>
  );
}

// Safely initialize HelloSkip with timeout to prevent blocking
// Gate behind env flag for production control
async function initializeHelloSkip() {
  // Dynamic import keeps HelloSkip code out of the main bundle.
  try {
    const mod = await import('./lib/helloskip');
    // call loader from dynamically imported module
    mod.loadHelloSkip();
  } catch (e) {
    console.warn('HelloSkip dynamic import failed, continuing app load', e);
  }
}

function Router() {
  const { session, user, isLoading } = useAuth();
  const [location, setLocation] = useLocation();
  const [initialized, setInitialized] = useState(false);
  
  // SSR guard - if window doesn't exist, skip initialization
  if (typeof window === "undefined") {
    return <LoadingScreen />;
  }

  // Initialize HelloSkip safely on first render (hard gate at call site)
  useEffect(() => {
    console.log("BOOT START");
    if (import.meta.env.VITE_SKIP_ENABLED === 'true') {
      initializeHelloSkip();
    } else {
      console.log('HelloSkip fully disabled at bootstrap');
    }
    setInitialized(true);
  }, []);

  useEffect(() => {
    if (session && location === "/login") {
      setLocation("/app");
    }
  }, [session, location, setLocation]);


  // 1. Still booting
  if (isLoading || !initialized) {
    console.log("GATE 1: Still booting", { isLoading, initialized });
    return <LoadingScreen />;
  }

  console.log("AUTH RESOLVED", {
    session: !!session,
    user: !!user,
    isLoading,
    initialized,
  });

  // 2. Booted, NOT logged in
  if (!session) {
    console.log("GATE 2: Booted, not logged in");
    return <UnauthenticatedApp />;
  }

  // 3. Booted, logged in
  console.log("GATE 3: Booted, logged in");
  return <AuthenticatedApp />;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <TooltipProvider>
          <Router />
          <Toaster />
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
// security scan refresh
