import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { RequireCandidateAuth } from '../components/auth/RequireCandidateAuth.tsx'
import { BookingCallListener } from '../components/interview/BookingCallListener.tsx'
import { CandidateLayout } from '../components/layout/CandidateLayout.tsx'
import { ScrollToTop } from '../components/routing/ScrollToTop.tsx'
import { AuthCallbackPage } from '../pages/AuthCallbackPage.tsx'
import { AuthPage } from '../pages/AuthPage.tsx'
import { UpdatePasswordPage } from '../pages/UpdatePasswordPage.tsx'
import { BookPage } from '../pages/BookPage.tsx'
import { CandidateProfilePage } from '../pages/CandidateProfilePage.tsx'
import { SettingsPage } from '../pages/SettingsPage.tsx'
import { ProductFeedbackPage } from '../pages/ProductFeedbackPage.tsx'
import { ReferFriendsPage } from '../pages/ReferFriendsPage.tsx'
import { ConfirmationPage } from '../pages/ConfirmationPage.tsx'
import { ExitSurveyPage } from '../pages/ExitSurveyPage.tsx'
import { FeedbackPage } from '../pages/FeedbackPage.tsx'
import { ReviewPage } from '../pages/ReviewPage.tsx'
import { FindPage } from '../pages/FindPage.tsx'
import { JobMatchPage } from '../pages/JobMatchPage.tsx'
import { HomePage } from '../pages/HomePage.tsx'
import { InterviewRoomPage } from '../pages/InterviewRoomPage.tsx'
import { InterviewsPage } from '../pages/InterviewsPage.tsx'
import { MatchesPage } from '../pages/MatchesPage.tsx'
import { NotificationsPage } from '../pages/NotificationsPage.tsx'
import { ProfilePage } from '../pages/ProfilePage.tsx'
import { PracticePage } from '../pages/PracticePage.tsx'
import { AiPracticePage } from '../pages/AiPracticePage.tsx'
import { PracticeProgressPage } from '../pages/PracticeProgressPage.tsx'
import { PracticeSessionDetailPage } from '../pages/PracticeSessionDetailPage.tsx'
import { PreparationPage } from '../pages/PreparationPage.tsx'
import { AtsCheckPage } from '../pages/AtsCheckPage.tsx'
import { AtsResumeStudioPage } from '../pages/AtsResumeStudioPage.tsx'
import { ResumeSkillsPage } from '../pages/ResumeSkillsPage.tsx'
import { ProgressPage } from '../pages/ProgressPage.tsx'
import { SearchPage } from '../pages/SearchPage.tsx'
import { WelcomePage } from '../pages/WelcomePage.tsx'
import {
  ContactPage,
  CookiePolicyPage,
  PricingTermsPage,
  PrivacyPage,
  RefundPolicyPage,
  TermsPage,
} from '../pages/LegalPages.tsx'
import { ResourcesPage } from '../pages/ResourcesPage.tsx'
import { HowItWorksPage, NotFoundPage } from '../pages/SupportingPages.tsx'
import { ProductFilmPage } from '../pages/ProductFilmPage.tsx'
import { AuthModalProvider } from '../state/authModal.tsx'

export function AppRouter() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <AuthModalProvider>
        <BookingCallListener />
        <Routes>
        <Route path="/product-film" element={<ProductFilmPage />} />
        <Route path="/candidate/exit-survey" element={<ExitSurveyPage />} />
        <Route element={<CandidateLayout />}>
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/cookies" element={<CookiePolicyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/refund-policy" element={<RefundPolicyPage />} />
          <Route path="/pricing" element={<PricingTermsPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/" element={<HomePage />} />
          <Route path="/candidate/how-it-works" element={<HowItWorksPage />} />
          <Route path="/candidate/login" element={<AuthPage mode="login" />} />
          <Route path="/candidate/register" element={<AuthPage mode="register" />} />
          <Route path="/candidate/auth/callback" element={<AuthCallbackPage />} />
          <Route path="/candidate/update-password" element={<UpdatePasswordPage />} />
          <Route element={<RequireCandidateAuth />}>
            <Route path="/candidate/welcome" element={<WelcomePage />} />
            <Route path="/candidate/find" element={<FindPage />} />
            <Route path="/candidate/job-match" element={<JobMatchPage />} />
            <Route path="/candidate/matches" element={<MatchesPage />} />
            <Route path="/candidate/interviewers" element={<SearchPage />} />
            <Route path="/candidate/interviewers/:id" element={<ProfilePage />} />
            <Route path="/candidate/interviewers/:id/book" element={<BookPage />} />
            <Route path="/candidate/interviews" element={<InterviewsPage />} />
            <Route path="/candidate/feedback/:id" element={<FeedbackPage />} />
            <Route path="/candidate/reviews/:id" element={<ReviewPage />} />
            <Route path="/candidate/progress" element={<ProgressPage />} />
            <Route path="/candidate/practice" element={<PracticePage />} />
            <Route path="/candidate/practice/mock" element={<AiPracticePage />} />
            <Route path="/candidate/practice/history" element={<PracticeProgressPage />} />
            <Route path="/candidate/practice/history/:id" element={<PracticeSessionDetailPage />} />
            <Route path="/candidate/preparation" element={<PreparationPage />} />
            <Route path="/candidate/resume-skills" element={<ResumeSkillsPage />} />
            <Route path="/candidate/ats-check" element={<AtsCheckPage />} />
            <Route path="/candidate/ats-check/studio" element={<AtsResumeStudioPage />} />
            <Route path="/candidate/practice/:type" element={<PracticePage />} />
            <Route path="/candidate/interview-types" element={<Navigate to="/candidate/interviewers" replace />} />
            <Route path="/candidate/resources" element={<ResourcesPage />} />
            <Route path="/candidate/notifications" element={<NotificationsPage />} />
            <Route path="/candidate/profile" element={<CandidateProfilePage />} />
            <Route path="/candidate/settings" element={<SettingsPage />} />
            <Route path="/candidate/feedback" element={<ProductFeedbackPage />} />
            <Route path="/candidate/refer" element={<ReferFriendsPage />} />
            <Route path="/candidate/booking/confirmation" element={<ConfirmationPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
        <Route element={<RequireCandidateAuth />}>
          <Route path="/candidate/interview/:id" element={<InterviewRoomPage />} />
        </Route>
        </Routes>
      </AuthModalProvider>
    </BrowserRouter>
  )
}
