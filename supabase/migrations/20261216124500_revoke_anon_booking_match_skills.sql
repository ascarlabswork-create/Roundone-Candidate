-- Booking skill RPCs are candidate-only. Keep them off the anonymous API.

REVOKE ALL ON FUNCTION public.set_booking_match_skills(uuid, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_booking_match_skills(uuid, text[]) TO authenticated;

REVOKE ALL ON FUNCTION public.refresh_open_booking_match_skills(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_open_booking_match_skills(text[]) TO authenticated;
