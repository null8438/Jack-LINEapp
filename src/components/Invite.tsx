import { useState } from 'react';
import { inviteUrl, type PairCreds } from '../lib/api';

/** 招待リンクを LINE で送る／コピーする */
export function Invite({ creds }: { creds: Pick<PairCreds, 'id' | 'secret'> }) {
  const [copied, setCopied] = useState(false);
  const url = inviteUrl(creds);
  const text = `ふたり会計に招待します\n${url}`;
  return (
    <div className="invite">
      <a className="btn-line" href={`https://line.me/R/share?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
        <span className="line-mark">LINE</span>
        LINEで送る
      </a>
      <button
        className="btn-outline"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          } catch {
            window.prompt('このリンクをコピーしてください', url);
          }
        }}
      >
        {copied ? 'コピーしました' : 'リンクをコピー'}
      </button>
    </div>
  );
}
