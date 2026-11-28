import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.tsx';
import { ToastProvider } from './context/ToastContext.tsx';
import { CompareProvider } from './context/CompareContext.tsx';
import { Navbar } from './components/Navbar.tsx';
import { CompareTray } from './components/CompareTray.tsx';
import { SupportWidget } from './components/SupportWidget.tsx';
import { Footer } from './components/Footer.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { VehiclesPage } from './pages/VehiclesPage.tsx';
import { VehicleDetailsPage } from './pages/VehicleDetailsPage.tsx';
import { RecommendationPage } from './pages/RecommendationPage.tsx';
import { ComparePage } from './pages/ComparePage.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { RegisterPage } from './pages/RegisterPage.tsx';
import { CustomerDashboardPage } from './pages/CustomerDashboardPage.tsx';
import { CustomerProfilePage } from './pages/CustomerProfilePage.tsx';
import { CheckoutPage, ReceiptPage } from './pages/CheckoutReceiptPage.tsx';
import { AdminPortalPage } from './pages/admin/AdminPortalPage.tsx';

function RouteTitleSync() {
  const { pathname } = useLocation();

  useEffect(() => {
    if (pathname === '/') {
      document.title = 'PRUVO — Your Journey. Your Choice. Your PRUVO.';
    } else if (pathname === '/vehicles') {
      document.title = 'Explore Vehicles | PRUVO';
    } else if (pathname.startsWith('/vehicles/')) {
      document.title = 'Vehicle Details | PRUVO';
    } else if (pathname === '/find-my-ride' || pathname === '/ai-recommend') {
      document.title = 'Find My Perfect Ride — SmartFit AI | PRUVO';
    } else if (pathname === '/compare') {
      document.title = 'Compare Vehicles | PRUVO';
    } else if (pathname === '/login') {
      document.title = 'Sign In | PRUVO';
    } else if (pathname === '/register') {
      document.title = 'Create Account | PRUVO';
    } else if (pathname === '/dashboard') {
      document.title = 'Customer Dashboard | PRUVO';
    } else if (pathname === '/profile') {
      document.title = 'Profile & Driving Licence | PRUVO';
    } else if (pathname.startsWith('/checkout/')) {
      document.title = 'Checkout | PRUVO';
    } else if (pathname.startsWith('/receipt/')) {
      document.title = 'Payment Receipt | PRUVO';
    } else if (pathname.startsWith('/admin')) {
      document.title = 'PRUVO Administration Portal';
    } else {
      document.title = 'PRUVO — Your Journey. Your Choice. Your PRUVO.';
    }
  }, [pathname]);

  return null;
}

export default function App() {
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const handleQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handleQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', handleQuota);
  }, []);

  return (
    <ToastProvider>
      <AuthProvider>
        <CompareProvider>
          <BrowserRouter>
            <RouteTitleSync />
            <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
              {mapsQuotaExceeded && (
                <div
                  role="alert"
                  className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm"
                >
                  <span>
                    Google Maps Platform quota reached. If you are the app owner, visit{' '}
                    <a
                      href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline font-semibold text-amber-950 hover:text-amber-800"
                    >
                      maps developer site
                    </a>{' '}
                    for instructions to update your account.
                  </span>
                </div>
              )}
              <Navbar />
              <div className="flex-1">
                <Routes>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/vehicles" element={<VehiclesPage />} />
                  <Route path="/vehicles/:id" element={<VehicleDetailsPage />} />
                  <Route path="/find-my-ride" element={<RecommendationPage />} />
                  <Route path="/ai-recommend" element={<RecommendationPage />} />
                  <Route path="/compare" element={<ComparePage />} />
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/register" element={<RegisterPage />} />
                  <Route path="/dashboard" element={<CustomerDashboardPage />} />
                  <Route path="/profile" element={<CustomerProfilePage />} />
                  <Route path="/checkout/:bookingId" element={<CheckoutPage />} />
                  <Route path="/receipt/booking/:bookingId" element={<ReceiptPage />} />
                  <Route path="/receipt/:paymentId" element={<ReceiptPage />} />
                  <Route path="/admin" element={<AdminPortalPage />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </div>
              <CompareTray />
              <SupportWidget />
              <Footer />
            </div>
          </BrowserRouter>
        </CompareProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
