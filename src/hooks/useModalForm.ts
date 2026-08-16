import { useState } from 'react';

export function useModalForm<T extends object>(initial: T) {
  const [open, setOpen] = useState(false);
  const [fields, setFields] = useState<T>(initial);

  const openModal = (preset?: Partial<T>) => {
    setFields({ ...initial, ...preset });
    setOpen(true);
  };
  const closeModal = () => setOpen(false);
  const onChange = (key: keyof T, value: any) => setFields(f => ({ ...f, [key]: value }));
  const reset = () => setFields(initial);

  return { open, fields, openModal, closeModal, onChange, reset, setFields, setOpen };
} 