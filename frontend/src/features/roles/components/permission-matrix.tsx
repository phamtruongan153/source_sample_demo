import { groupPermissions, type Permission } from "@/features/roles/api/roles-api";

interface PermissionMatrixProps {
  permissions: Permission[];
  selected: Set<string>;
  onToggle: (code: string) => void;
  readOnly: boolean;
  /** Codes the current actor may grant; others are disabled (no escalation). */
  grantable: Set<string>;
}

/** Resource × action checkbox matrix built from the permission catalogue. */
export function PermissionMatrix({
  permissions,
  selected,
  onToggle,
  readOnly,
  grantable,
}: PermissionMatrixProps) {
  const groups = groupPermissions(permissions);
  return (
    <div className="divide-y">
      {[...groups.entries()].map(([resource, items]) => (
        <fieldset key={resource} className="grid gap-2 py-3 sm:grid-cols-[10rem_1fr]">
          <legend className="contents">
            <span className="font-medium capitalize">{resource}</span>
          </legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {items.map((permission) => {
              const action = permission.code.split(":")[1] ?? permission.code;
              const disabled = readOnly || !grantable.has(permission.code);
              return (
                <label
                  key={permission.code}
                  className="flex items-center gap-2 text-sm"
                  title={permission.description}
                >
                  <input
                    type="checkbox"
                    className="accent-primary size-4"
                    checked={selected.has(permission.code)}
                    disabled={disabled}
                    onChange={() => onToggle(permission.code)}
                    aria-describedby={`perm-${permission.code}`}
                  />
                  <span>{action}</span>
                  <span id={`perm-${permission.code}`} className="sr-only">
                    {permission.description}
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
