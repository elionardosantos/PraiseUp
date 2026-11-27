import { useId, useState, type FormEvent } from 'react';
import { LoaderCircle } from 'lucide-react';
import { supabase } from './lib/supabase';
import { validatePassword } from './lib/auth';

export default function PasswordForm({
  onComplete,
  onSkip,
}: {
  onComplete: () => void;
  onSkip?: () => void;
}) {
  const id = useId();
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: FormEvent, skip = false) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (!skip) validatePassword(password, confirmation);
      const { error } = await supabase!.auth.updateUser({
        ...(!skip ? { password } : {}),
        data: { password_setup_complete: true },
      });
      if (error) throw error;
      setPassword('');
      setConfirmation('');
      if (skip) onSkip?.();
      else onComplete();
    } catch (error) {
      setError(
        error instanceof Error ? error.message : 'Não foi possível salvar. Tente novamente.',
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit}>
      <div className="field">
        <label htmlFor={`${id}-password`}>Nova senha</label>
        <input
          id={`${id}-password`}
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={busy}
        />
        <small>Use pelo menos 8 caracteres. O acesso por link continuará disponível.</small>
      </div>
      <div className="field">
        <label htmlFor={`${id}-confirmation`}>Confirmar senha</label>
        <input
          id={`${id}-confirmation`}
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
          disabled={busy}
        />
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button className="button primary full" disabled={busy}>
        {busy ? <LoaderCircle className="spin" size={18} /> : 'Salvar senha'}
      </button>
      {onSkip && (
        <button
          className="button ghost full"
          type="button"
          disabled={busy}
          onClick={(event) => void submit(event, true)}
        >
          Pular por enquanto
        </button>
      )}
    </form>
  );
}
