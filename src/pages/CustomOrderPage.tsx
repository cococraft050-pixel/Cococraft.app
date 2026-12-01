import { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';

export function CustomOrderPage() {
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, contact, message }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not send your request.');
      }
      setSubmitted(true);
      setName('');
      setContact('');
      setMessage('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not send your request.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-14 space-y-8">
      <div className="space-y-3">
        <p className="text-xs font-medium text-[#635E56]">Bespoke Textile Commissions</p>
        <h1 className="font-display text-4xl font-semibold text-[#1C1B19]">
          Have a creative idea in mind?
        </h1>
        <p className="text-base text-[#635E56] leading-relaxed">
          We welcome personalized designs, decorative textile artwork, custom portraits, and bulk orders for events or interior spaces.
        </p>
      </div>

      {submitted ? (
        <div className="bg-white border border-[#E5E0D8] rounded-lg p-8 space-y-4">
          <div className="flex items-center gap-2.5 text-[#3F5E45]">
            <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
            <h2 className="font-display text-2xl font-semibold text-[#1C1B19]">Thank you!</h2>
          </div>
          <p className="text-sm text-[#635E56] leading-relaxed">
            Your custom order request has been saved. Kanwal will review your idea and reach out soon.
          </p>
          <button
            type="button"
            onClick={() => setSubmitted(false)}
            className="px-4 py-2 text-sm font-medium bg-[#3F5E45] text-white rounded-md hover:bg-[#324C37] cursor-pointer"
          >
            Send another request
          </button>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="bg-white border border-[#E5E0D8] rounded-lg p-6 sm:p-8 space-y-5"
        >
          {error && (
            <p className="text-sm text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] px-3 py-2 rounded">
              {error}
            </p>
          )}
          <div>
            <label className="block text-xs font-medium text-[#1C1B19] mb-1.5">Name</label>
            <input
              type="text"
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F6] border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#1C1B19] mb-1.5">
              Phone or email
            </label>
            <input
              type="text"
              required
              maxLength={100}
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              placeholder="WhatsApp number or email address"
              className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F6] border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#1C1B19] mb-1.5">Your idea</label>
            <textarea
              required
              maxLength={1000}
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe the size, colors, theme, or occasion..."
              className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9F6] border border-[#E5E0D8] rounded-md focus:outline-none focus:border-[#3F5E45]"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-2.5 text-sm font-medium bg-[#3F5E45] text-white rounded-md hover:bg-[#324C37] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {submitting ? 'Sending...' : 'Send request'}
          </button>
        </form>
      )}
    </div>
  );
}
