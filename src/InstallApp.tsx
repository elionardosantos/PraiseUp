import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Download, X } from 'lucide-react';

interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const InstallContext = createContext<{ installed: boolean; install: () => void }>({
  installed: false,
  install: () => {},
});

export function InstallProvider({ children }: { children: ReactNode }) {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [help, setHelp] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)');
    const update = () =>
      setInstalled(
        standalone.matches || !!(navigator as Navigator & { standalone?: boolean }).standalone,
      );
    const available = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    };
    const complete = () => {
      setInstalled(true);
      setPrompt(null);
      setHelp(false);
    };
    update();
    standalone.addEventListener('change', update);
    window.addEventListener('beforeinstallprompt', available);
    window.addEventListener('appinstalled', complete);
    return () => {
      standalone.removeEventListener('change', update);
      window.removeEventListener('beforeinstallprompt', available);
      window.removeEventListener('appinstalled', complete);
    };
  }, []);

  useEffect(() => {
    if (help) dialog.current?.showModal();
    else dialog.current?.close();
  }, [help]);

  const install = async () => {
    if (busy) return;
    if (!prompt) {
      setHelp(true);
      return;
    }
    setBusy(true);
    try {
      await prompt.prompt();
      await prompt.userChoice;
    } catch {
      setHelp(true);
    } finally {
      setPrompt(null);
      setBusy(false);
    }
  };

  return (
    <InstallContext.Provider value={{ installed, install }}>
      {children}
      <dialog
        ref={dialog}
        className="install-dialog"
        aria-labelledby="install-title"
        onClose={() => setHelp(false)}
      >
        <div className="modal-header">
          <h2 id="install-title">Instalar o PraiseUp</h2>
          <button
            className="icon-button"
            aria-label="Fechar instruções"
            onClick={() => setHelp(false)}
          >
            <X size={20} />
          </button>
        </div>
        <p>Tenha o PraiseUp na tela inicial e abra como um aplicativo.</p>
        {ios ? (
          <ol>
            <li>Abra este site no Safari.</li>
            <li>
              Toque em <strong>Compartilhar</strong> (quadrado com seta para cima).
            </li>
            <li>
              Escolha <strong>Adicionar à Tela de Início</strong> e confirme em{' '}
              <strong>Adicionar</strong>.
            </li>
          </ol>
        ) : (
          <p>
            Abra o menu do navegador e procure <strong>Instalar aplicativo</strong> ou{' '}
            <strong>Adicionar à tela inicial</strong>. Se a opção não aparecer, tente no Chrome ou
            Edge atualizado. A instalação depende do navegador e de uma conexão HTTPS.
          </p>
        )}
        <p>É necessário acesso à internet para consultar e atualizar os dados.</p>
        <button className="button primary full" onClick={() => setHelp(false)}>
          Entendi
        </button>
      </dialog>
    </InstallContext.Provider>
  );
}

export default function InstallApp({ sidebar = false }: { sidebar?: boolean }) {
  const { installed, install } = useContext(InstallContext);
  if (installed) return null;
  return (
    <button className={`button primary ${sidebar ? 'install-sidebar' : 'full'}`} onClick={install}>
      <Download size={18} /> Instalar aplicativo
    </button>
  );
}
