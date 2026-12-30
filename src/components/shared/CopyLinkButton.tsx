"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Check, Copy, Share2 } from "lucide-react";
import { SITE_URL } from "@/lib/site";

const noSubscribe = () => () => {};

/**
 * A read-only, copyable input showing the full URL for an app-relative path
 * (e.g. /join/slug or /a/slug/token). If the clipboard is blocked the text is
 * selected for a manual copy. Pass `shareTitle` to also offer the device's
 * share sheet where the browser has one.
 */
export function CopyLinkButton({ path, shareTitle }: { path: string; shareTitle?: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  // The server doesn't know which host the page was opened on; it renders the canonical one.
  const origin = useSyncExternalStore(
    noSubscribe,
    () => window.location.origin,
    () => SITE_URL
  );
  const canShare = useSyncExternalStore(
    noSubscribe,
    () => typeof navigator.share === "function",
    () => false
  );
  const url = `${origin}${path}`;

  function selectText() {
    inputRef.current?.focus();
    inputRef.current?.select();
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopyFailed(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      selectText();
      setCopyFailed(true);
    }
  }

  async function handleShare() {
    try {
      await navigator.share({ title: shareTitle, url });
    } catch {
      // Cancelled, or the share sheet failed — the link is still right there to copy.
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          ref={inputRef}
          readOnly
          value={url}
          aria-label="Link"
          onClick={(e) => e.currentTarget.select()}
        />
        <div className="flex gap-2">
          <Button type="button" onClick={handleCopy} variant="outline" className="flex-1 sm:flex-none">
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copied" : "Copy"}
          </Button>
          {shareTitle && canShare && (
            <Button type="button" onClick={handleShare} variant="outline" className="flex-1 sm:flex-none">
              <Share2 className="h-4 w-4" />
              Share
            </Button>
          )}
        </div>
      </div>
      {copyFailed && (
        <p role="status" className="text-xs text-muted-foreground">
          Couldn&apos;t copy automatically. The link is selected — press Ctrl+C (⌘C on a Mac) to copy it.
        </p>
      )}
    </div>
  );
}
