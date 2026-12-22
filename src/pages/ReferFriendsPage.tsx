import { useState } from 'react'
import { Gift } from 'lucide-react'
import { Button } from '../components/ui/Button.tsx'
import { Card, PageHeader } from '../components/ui/primitives.tsx'
import { candidateInviteUrl, candidateReferralDisplay } from '../lib/referral.ts'
import { useSession } from '../state/session.tsx'
import { useToast } from '../state/toast.tsx'

export function ReferFriendsPage() {
  const { account } = useSession()
  const { pushToast } = useToast()
  const [copying, setCopying] = useState(false)
  const userId = account?.userId?.trim() ?? ''
  const inviteUrl = userId ? candidateInviteUrl(userId) : ''
  const displayCode = userId ? candidateReferralDisplay(userId) : ''

  async function copyLink() {
    if (!inviteUrl) return
    setCopying(true)
    try {
      await navigator.clipboard.writeText(inviteUrl)
      pushToast('Invite link copied')
    } catch {
      pushToast('Could not copy. Select the link and copy it yourself.')
    } finally {
      setCopying(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6">
      <PageHeader title="Refer friends" subtitle="Share your link so friends can join as candidates." />
      <Card className="p-6">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-navy-950/12 bg-white">
            <Gift className="h-5 w-5 text-navy-950" aria-hidden />
          </span>
          <div>
            <p className="font-semibold text-navy-950">Share with friends</p>
            <p className="mt-1 text-sm text-slate-600">Send this link. Your public ID is the referral code.</p>
          </div>
        </div>
        {userId ? (
          <div className="mt-5 space-y-3">
            <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">Your code</p>
            <p className="font-mono text-lg font-semibold text-navy-950">{displayCode}</p>
            <p className="break-all rounded-xl border border-navy-950/10 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              {inviteUrl}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => void copyLink()} disabled={copying}>
                {copying ? 'Copying…' : 'Copy link'}
              </Button>
              <a
                className="inline-flex h-11 items-center rounded-xl border border-navy-950/12 bg-white px-4 text-sm font-medium text-navy-950 hover:border-coral-600 hover:text-coral-700"
                href={`https://wa.me/?text=${encodeURIComponent(`Join me on jobround.ai: ${inviteUrl}`)}`}
                target="_blank"
                rel="noreferrer"
              >
                Share on WhatsApp
              </a>
            </div>
          </div>
        ) : (
          <p className="mt-5 text-sm text-slate-600">Your invite code appears after your profile finishes loading.</p>
        )}
      </Card>
      <Card className="p-6">
        <h2 className="font-semibold text-navy-950">How it works</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-600">
          <li>Copy your link and send it to friends.</li>
          <li>They sign up on jobround.ai from that link.</li>
        </ol>
      </Card>
    </div>
  )
}
