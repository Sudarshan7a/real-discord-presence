import { containsRawIpv4 } from '@shared/activity-composer';
import { isStrictHttpsUrl } from '@shared/pack-schema';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';

export function validateOptionalHttpsUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!isStrictHttpsUrl(trimmed)) {
    return 'Must be a valid https:// URL (http://, javascript:, file:// blocked)';
  }
  if (containsRawIpv4(trimmed)) {
    return 'Raw IPv4 URLs are blocked by Privacy by Default';
  }
  return null;
}

interface HttpsUrlFieldProps {
  id: string;
  label: string;
  value: string;
  placeholder: string;
  onChange: (val: string) => void;
}

export function HttpsUrlField({ id, label, value, placeholder, onChange }: HttpsUrlFieldProps) {
  const err = validateOptionalHttpsUrl(value);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="text-[11px] font-medium text-muted-foreground">
          {label}
        </label>
        <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
          {value.length}/256
        </span>
      </div>
      <InputGroup>
        <InputGroupAddon align="inline-start" className="font-mono text-[11px] text-muted-foreground">
          https://
        </InputGroupAddon>
        <InputGroupInput
          id={id}
          size="sm"
          maxLength={256}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          aria-invalid={Boolean(err) || undefined}
        />
      </InputGroup>
      {err ? <p className="text-[11px] text-destructive">{err}</p> : null}
    </div>
  );
}
