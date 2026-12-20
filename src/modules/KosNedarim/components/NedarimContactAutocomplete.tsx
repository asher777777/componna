import React, { useState, useEffect, useRef, useMemo } from 'react';
import { User, Search, Phone, Mail, X, UserCheck } from 'lucide-react';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import { useSystemConnection } from '../../../core/connection/SystemConnectionContext';
import { resolveCurrentTenantId, ROOT_TENANT_ID } from '../../../core/tenant/tenantResolver';

export interface NedarimCrmContact {
  id: string;
  name: string;
  phone: string;
  email: string;
  tz?: string;
}

interface NedarimContactAutocompleteProps {
  value: string;
  onChange: (val: string) => void;
  onSelectContact: (contact: NedarimCrmContact) => void;
  selectedContact: NedarimCrmContact | null;
  onClearSelection?: () => void;
  placeholder?: string;
  isDark?: boolean;
  required?: boolean;
}

export const NedarimContactAutocomplete: React.FC<NedarimContactAutocompleteProps> = ({
  value,
  onChange,
  onSelectContact,
  selectedContact,
  onClearSelection,
  placeholder = 'ישראל ישראלי (הקלד לחיפוש מהיר ב-CRM)',
  isDark = true,
  required = true,
}) => {
  const { db } = useSystemConnection();
  const [contacts, setContacts] = useState<NedarimCrmContact[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!db) return;
    const tenantId = (typeof window !== 'undefined' ? resolveCurrentTenantId() : ROOT_TENANT_ID) || '_master';
    const colPath =
      tenantId === ROOT_TENANT_ID || tenantId === '_master'
        ? 'contacts'
        : `tenants/${tenantId}/contacts`;

    getDocs(query(collection(db, colPath), limit(150)))
      .then((snap) => {
        const list: NedarimCrmContact[] = snap.docs
          .map((d) => {
            const data = d.data();
            const name = String(
              data.conta_name || data.kosun_crm_name || data.name || data.fullName || ''
            ).trim();
            if (!name) return null;
            return {
              id: d.id,
              name,
              phone: String(data.conta_phone || data.kosun_crm_phone || data.phone || data.mobile || '').trim(),
              email: String(data.email || data.kosun_crm_email || '').trim(),
              tz: String(data.tg1 || data.tz || data.idNumber || '').trim(),
            };
          })
          .filter(Boolean) as NedarimCrmContact[];
        setContacts(list);
      })
      .catch(() => {});
  }, [db]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filtered = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return contacts.slice(0, 8);
    return contacts
      .filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.phone.includes(q) ||
          c.email.toLowerCase().includes(q)
      )
      .slice(0, 10);
  }, [contacts, value]);

  const inputClass = isDark
    ? 'bg-slate-950/90 border-slate-700/80 text-white placeholder-slate-500 focus:border-indigo-500'
    : 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400 focus:border-indigo-500';

  return (
    <div ref={containerRef} className="relative">
      <div className="relative flex items-center">
        <User className="w-4 h-4 text-slate-400 absolute right-3 pointer-events-none" />
        <input
          type="text"
          value={value}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setIsOpen(true);
            if (selectedContact && onClearSelection) {
              onClearSelection();
            }
          }}
          placeholder={placeholder}
          required={required}
          className={`w-full pr-9 pl-9 py-2.5 rounded-xl border text-sm outline-none transition ${inputClass}`}
        />
        {selectedContact ? (
          <button
            type="button"
            onClick={() => {
              onChange('');
              onClearSelection?.();
            }}
            title="נקה בחירת איש קשר"
            className="absolute left-2.5 text-emerald-500 hover:text-rose-400 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
        )}
      </div>

      {selectedContact && (
        <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-emerald-500 font-semibold">
          <UserCheck className="w-3.5 h-3.5" />
          <span>מקושר לאיש קשר מ-CRM: {selectedContact.name}</span>
        </div>
      )}

      {isOpen && filtered.length > 0 && (
        <div
          className={`absolute z-30 w-full mt-1.5 rounded-xl border shadow-2xl max-h-60 overflow-y-auto ${
            isDark ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-200'
          }`}
        >
          {filtered.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                onSelectContact(c);
                setIsOpen(false);
              }}
              className={`w-full text-right px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs transition cursor-pointer border-b last:border-b-0 ${
                isDark
                  ? 'border-slate-800 hover:bg-slate-800/80 text-slate-200'
                  : 'border-slate-100 hover:bg-slate-50 text-slate-800'
              }`}
            >
              <span className="font-bold truncate">{c.name}</span>
              <div className="flex items-center gap-2 text-[11px] text-slate-400 shrink-0" dir="ltr">
                {c.phone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="w-3 h-3" />
                    {c.phone}
                  </span>
                )}
                {c.email && (
                  <span className="hidden sm:inline-flex items-center gap-1">
                    <Mail className="w-3 h-3" />
                    {c.email}
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
