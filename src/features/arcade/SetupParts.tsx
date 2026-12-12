import { useState, type ReactNode } from "react";
import { FolderOpen } from "lucide-react";
import { api, errorText } from "../../lib/api";
import { Switch } from "../../components/common";

/**
 * Configuration's pieces (D-275, D-276), the same in every tab: a card with its title, a line on what
 * it's for and its button at its top; options as rows with a switch, apart, a thin line between; and
 * folders in a field of their own, whose folder icon opens them in File Explorer.
 */
export function SetupCard({ title, count, description, action, children, foot, className }: { title: ReactNode; count?: number | null; description?: ReactNode; action?: ReactNode; children?: ReactNode; foot?: ReactNode; className?: string }) {
  return (
    <section className={`setup-card${className ? ` ${className}` : ""}`}>
      <header className="setup-card-head">
        <div>
          <h3>
            {title}
            {count != null && count > 0 && <span className="count">{count}</span>}
          </h3>
          {description && <p className="muted">{description}</p>}
        </div>
        {action}
      </header>
      {/* What's in it scrolls on its own when it doesn't fit (D-277); its head and foot stay. */}
      <div className="setup-card-body">{children}</div>
      {foot && <div className="setup-card-foot">{foot}</div>}
    </section>
  );
}

/** An option: its switch, its name and what it does. */
export function OptionRow({ checked, onChange, title, extra, children }: { checked: boolean; onChange: (on: boolean) => void; title: string; extra?: ReactNode; children?: ReactNode }) {
  return (
    <label className="setup-option">
      <Switch checked={checked} onChange={onChange} label={title} />
      <span className="setup-option-text">
        <b>
          {title}
          {extra}
        </b>
        {children && <small>{children}</small>}
      </span>
    </label>
  );
}

/** A folder's icon: opens it in File Explorer (or the file manager) when it's there. */
export function OpenFolderButton({ path, missing }: { path: string | null | undefined; missing?: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!path || missing) return <FolderOpen size={15} className="setup-field-icon" aria-hidden />;
  return (
    <button
      type="button"
      className="icon-btn setup-field-open"
      title={failed ?? "Open in File Explorer"}
      aria-label={`Open ${path} in File Explorer`}
      onClick={() => {
        setFailed(null);
        api.folderOpen(path).catch((reason) => setFailed(errorText(reason)));
      }}
    >
      <FolderOpen size={15} />
    </button>
  );
}

/** A folder in a field: its icon (opening it), its path cut short with an ellipsis, a note, its buttons. */
export function FolderField({ path, opens, missing, note, quiet, children }: { path: string | null | undefined; opens?: string; missing?: boolean; note?: ReactNode; quiet?: boolean; children?: ReactNode }) {
  return (
    <div className={`setup-field${quiet ? " quiet" : ""}${missing ? " missing" : ""}`}>
      <OpenFolderButton path={opens ?? path} missing={missing} />
      <span className="setup-field-path" title={path ?? undefined}>
        {path ?? "No folder found"}
      </span>
      {note}
      {children}
    </div>
  );
}
