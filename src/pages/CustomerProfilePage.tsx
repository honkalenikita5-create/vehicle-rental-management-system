import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Camera, FileCheck2, Upload, X } from 'lucide-react';
import { apiFetch, readFileAsBase64 } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import type { DrivingLicence, UserPublic } from '../shared/types.ts';
import { StatusBadge } from '../components/StatusBadge.tsx';
import { KycDocumentsSection } from '../components/KycDocumentsSection.tsx';
import { CameraCaptureModal, type CameraCaptureResult } from '../components/CameraCaptureModal.tsx';

export function CustomerProfilePage() {
  const { user, loading: authLoading, setUser } = useAuth();
  const { showToast } = useToast();
  const location = useLocation();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [profileMsg, setProfileMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passMsg, setPassMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [savingPass, setSavingPass] = useState(false);

  const [licence, setLicence] = useState<DrivingLicence | null>(null);
  const [licenceNumber, setLicenceNumber] = useState('');
  const [issuingState, setIssuingState] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [docBase64, setDocBase64] = useState<string | null>(null);
  const [docMime, setDocMime] = useState<string | null>(null);
  const [docFileName, setDocFileName] = useState<string>('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [licMsg, setLicMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [savingLic, setSavingLic] = useState(false);

  useEffect(() => {
    if (!user || user.role !== 'CUSTOMER') return;
    setFullName(user.fullName);
    setEmail(user.email);
    setPhone(user.phone);
    apiFetch<{ licence: DrivingLicence | null }>('/api/customer/licence')
      .then((res) => {
        if (res.licence) {
          setLicence(res.licence);
          setLicenceNumber(res.licence.licenceNumber);
          setIssuingState(res.licence.issuingState);
          setExpiryDate(res.licence.expiryDate);
        }
      })
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    if (location.hash === '#kyc') {
      const el = document.getElementById('kyc');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [location.hash]);

  if (authLoading) return <div className="max-w-5xl mx-auto p-8 text-sm text-slate-500">Loading profile...</div>;
  if (!user) return <Navigate to="/login?redirect=/profile" replace />;
  if (user.role === 'ADMIN') return <Navigate to="/admin" replace />;

  const handleProfileSave = async (e: FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    setSavingProfile(true);
    try {
      const res = await apiFetch<{ profile: UserPublic }>('/api/customer/profile', {
        method: 'PUT',
        body: JSON.stringify({ fullName, email, phone }),
      });
      setUser(res.profile);
      setProfileMsg({ type: 'success', text: 'Profile updated successfully.' });
      showToast('Profile updated successfully.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Update failed.';
      setProfileMsg({ type: 'error', text: msg });
      showToast(msg, 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordSave = async (e: FormEvent) => {
    e.preventDefault();
    setPassMsg(null);
    setSavingPass(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/customer/password', {
        method: 'PUT',
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      setPassMsg({ type: 'success', text: res.message });
      showToast(res.message, 'success');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Password change failed.';
      setPassMsg({ type: 'error', text: msg });
      showToast(msg, 'error');
    } finally {
      setSavingPass(false);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setDocFileName(file.name);
    setDocMime(file.type);
    const b64 = await readFileAsBase64(file);
    setDocBase64(b64);
  };

  const handleCameraConfirm = (result: CameraCaptureResult) => {
    setDocFileName(result.fileName);
    setDocMime(result.mimeType);
    setDocBase64(result.dataUrl);
    setLicMsg(null);
    showToast('Driving licence photo captured. Review details and submit for verification.', 'info');
  };

  const handleLicenceSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLicMsg(null);
    setSavingLic(true);
    try {
      const res = await apiFetch<{ licence: DrivingLicence }>('/api/customer/licence', {
        method: 'POST',
        body: JSON.stringify({
          licenceNumber,
          issuingState,
          expiryDate,
          documentBase64: docBase64,
          documentMime: docMime,
        }),
      });
      setLicence(res.licence);
      setDocBase64(null);
      setDocMime(null);
      setDocFileName('');
      setLicMsg({ type: 'success', text: 'Driving licence saved and queued for admin verification.' });
      showToast('Driving licence submitted for verification.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed.';
      setLicMsg({ type: 'error', text: msg });
      showToast(msg, 'error');
    } finally {
      setSavingLic(false);
    }
  };

  const licenceBadgeStatus = !licence
    ? 'Not Uploaded'
    : licence.status === 'Pending'
      ? 'Pending Verification'
      : licence.status;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-slate-900">Profile, KYC &amp; Driving Licence</h1>
        <p className="mt-1 text-sm text-slate-600">
          Keep your contact details, Aadhaar &amp; Driving Licence KYC documents, and licence details up to date. All identity files are stored privately and restricted to you and authorized PRUVO administrators.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Profile details */}
        <form onSubmit={handleProfileSave} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900">Personal Details</h2>

          <div>
            <label htmlFor="prof-name" className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
            <input
              id="prof-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label htmlFor="prof-email" className="block text-xs font-semibold text-slate-700 mb-1">Email Address</label>
            <input
              id="prof-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label htmlFor="prof-phone" className="block text-xs font-semibold text-slate-700 mb-1">Mobile Number</label>
            <input
              id="prof-phone"
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          {profileMsg && (
            <div className={`p-3 text-xs rounded-lg border ${profileMsg.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
              {profileMsg.text}
            </div>
          )}

          <button
            type="submit"
            disabled={savingProfile}
            className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer"
          >
            {savingProfile ? 'Saving...' : 'Save Profile'}
          </button>
        </form>

        {/* Change Password */}
        <form onSubmit={handlePasswordSave} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-bold text-slate-900">Change Password</h2>

          <div>
            <label htmlFor="cur-pass" className="block text-xs font-semibold text-slate-700 mb-1">Current Password</label>
            <input
              id="cur-pass"
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label htmlFor="new-pass" className="block text-xs font-semibold text-slate-700 mb-1">New Password</label>
            <input
              id="new-pass"
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label htmlFor="cnf-pass" className="block text-xs font-semibold text-slate-700 mb-1">Confirm New Password</label>
            <input
              id="cnf-pass"
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          {passMsg && (
            <div className={`p-3 text-xs rounded-lg border ${passMsg.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
              {passMsg.text}
            </div>
          )}

          <button
            type="submit"
            disabled={savingPass}
            className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            {savingPass ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </div>

      {/* My Documents / KYC Verification */}
      <KycDocumentsSection />

      {/* Driving Licence Metadata & Status */}
      <form onSubmit={handleLicenceSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900">Driving Licence Verification</h2>
              <span className="px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide bg-amber-100 text-amber-900 border border-amber-300 rounded">
                DEMO VERIFICATION
              </span>
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              DEMO VERIFICATION workflow — no live government API is queried. Accepted formats: JPEG, PNG, WebP, or PDF (max 4 MB).
            </p>
          </div>
          <StatusBadge status={licenceBadgeStatus} />
        </div>

        {licence?.reviewerNotes && (
          <p className="p-3 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700">
            Reviewer note: {licence.reviewerNotes}
          </p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="lic-num" className="block text-xs font-semibold text-slate-700 mb-1">Licence Number</label>
            <input
              id="lic-num"
              type="text"
              required
              value={licenceNumber}
              onChange={(e) => setLicenceNumber(e.target.value)}
              placeholder="KA03 20210012345"
              className="w-full h-10 px-3 text-sm font-mono uppercase border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label htmlFor="lic-state" className="block text-xs font-semibold text-slate-700 mb-1">Issuing State / RTO</label>
            <input
              id="lic-state"
              type="text"
              required
              value={issuingState}
              onChange={(e) => setIssuingState(e.target.value)}
              placeholder="Karnataka (KA-03)"
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label htmlFor="lic-exp" className="block text-xs font-semibold text-slate-700 mb-1">Expiry Date</label>
            <input
              id="lic-exp"
              type="date"
              required
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
            />
          </div>
        </div>

        <div className="space-y-3 p-4 bg-slate-50 border border-dashed border-slate-300 rounded-lg">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Upload className="w-5 h-5 text-slate-500 shrink-0" aria-hidden="true" />
              <div>
                <p className="text-xs font-semibold text-slate-800">
                  {docFileName ? `Selected: ${docFileName}` : licence?.documentPath ? 'Replace uploaded driving licence photo or file' : 'Upload or capture a photo of your driving licence'}
                </p>
                <p className="text-[11px] text-slate-500">Protected server storage · Authenticated access only</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCameraOpen(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 px-3 py-1.5 rounded-lg cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                Use Camera
              </button>

              <label
                htmlFor="lic-file"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 bg-white border border-blue-200 hover:bg-blue-50 px-3 py-1.5 rounded-lg cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                Choose File
              </label>
              <input
                id="lic-file"
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={handleFileChange}
                className="sr-only"
              />

              {licence?.documentPath && (
                <a
                  href={`/api/files/licence/${user.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 px-3 py-1.5 rounded-lg hover:bg-slate-50"
                >
                  <FileCheck2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                  View Uploaded Document
                </a>
              )}
            </div>
          </div>

          {docBase64 && docMime?.startsWith('image/') && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-3 border-t border-slate-200">
              <img
                src={docBase64}
                alt="New driving licence preview"
                className="w-36 h-24 object-cover rounded-lg border border-slate-300 bg-white"
              />
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-900">Ready to upload: {docFileName || 'Captured licence photo'}</p>
                <p className="text-[11px] text-slate-500">Click Submit Driving Licence below to save and queue for admin verification.</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCameraOpen(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                  >
                    <Camera className="w-3 h-3" aria-hidden="true" />
                    Retake with Camera
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDocBase64(null);
                      setDocMime(null);
                      setDocFileName('');
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-red-700 cursor-pointer"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                    Clear
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {licMsg && (
          <div className={`p-3 text-xs rounded-lg border ${licMsg.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
            {licMsg.text}
          </div>
        )}

        <button
          type="submit"
          disabled={savingLic}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer disabled:opacity-60"
        >
          {savingLic ? 'Uploading...' : 'Submit Driving Licence'}
        </button>
      </form>

      <CameraCaptureModal
        open={cameraOpen}
        title="Capture Driving Licence Photo"
        subtitle="Hold your driving licence steady inside the frame so your photo, DL number, and validity date are clearly legible."
        filePrefix="driving-licence"
        onClose={() => setCameraOpen(false)}
        onConfirm={handleCameraConfirm}
      />
    </div>
  );
}
