import { FileText, Mic, Plus, Send, Square, Trash2 } from "lucide-react";
import type { ChangeEvent, KeyboardEvent, RefObject } from "react";
import { Button, IconButton } from "@/shared/ui/kds/Button.tsx";
import { questionError } from "@/features/chat/api/chat.api.ts";
import { useDictation } from "./useDictation.ts";
import { DOCUMENT_ACCEPT } from "@/features/documents/lib/upload-policy.ts";
import { InlineAlert } from "@/shared/ui/kds/Alert.tsx";
interface ComposerProps {
  fileInputRef: RefObject<HTMLInputElement | null>;
  isBusy: boolean;
  onClearFile: () => void;
  onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onOpenFilePicker: () => void;
  onQuestionChange: (question: string) => void;
  onSubmit: () => void;
  onUploadOnly: () => void;
  question: string;
  selectedFile: File | null;
  isStarterState?: boolean;
  onDictate: (transcript: string) => void;
}
export function ChatComposer({
  fileInputRef,
  isBusy,
  onClearFile,
  onFileChange,
  onOpenFilePicker,
  onQuestionChange,
  onSubmit,
  onUploadOnly,
  question,
  selectedFile,
  isStarterState = false,
  onDictate,
}: ComposerProps) {
  const validationError = questionError(question);
  const dictation = useDictation(onDictate);
  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      if (!validationError && !isBusy) onSubmit();
    }
  }
  return (
    <footer className={`composer ${isStarterState ? "starter-composer" : ""}`}>
      {selectedFile && (
        <div className="attachment-bar">
          <FileText size={16} aria-hidden="true" />
          <span>{selectedFile.name}</span>
          <Button
            variant="ghost"
            className="mini-action"
            onClick={onUploadOnly}
            disabled={isBusy}
          >
            Procesar
          </Button>
          <IconButton
            variant="ghost"
            onClick={onClearFile}
            disabled={isBusy}
            aria-label="Quitar archivo"
          >
            <Trash2 size={15} aria-hidden="true" />
          </IconButton>
        </div>
      )}
      <div className="composer-box">
        <IconButton
          variant="ghost"
          className="attach-button"
          onClick={onOpenFilePicker}
          disabled={isBusy}
          aria-label="Adjuntar documento"
        >
          <Plus size={20} aria-hidden="true" />
        </IconButton>
        <textarea
          aria-label="Pregunta documental"
          aria-invalid={!!validationError}
          aria-describedby={
            validationError ? "composer-error composer-help" : "composer-help"
          }
          value={question}
          onChange={(event) => onQuestionChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={
            selectedFile
              ? "Pregunta sobre el documento adjunto…"
              : "Pregunta sobre tus documentos…"
          }
        />
        {dictation.supported && (
          <IconButton
            variant="ghost"
            className="mic-button"
            aria-label={
              dictation.listening ? "Detener dictado" : "Dictar por voz"
            }
            aria-pressed={dictation.listening}
            disabled={isBusy}
            onClick={dictation.toggle}
          >
            {dictation.listening ? (
              <Square size={17} aria-hidden="true" />
            ) : (
              <Mic size={19} aria-hidden="true" />
            )}
          </IconButton>
        )}
        <IconButton
          variant="primary"
          className="send-button"
          onClick={onSubmit}
          disabled={isBusy || !!validationError || !question.trim()}
          aria-label="Enviar pregunta"
        >
          <Send size={18} aria-hidden="true" />
        </IconButton>
      </div>
      {validationError && (
        <InlineAlert status="error" id="composer-error">
          {validationError}
        </InlineAlert>
      )}
      <p className="composer-help" id="composer-help">
        Enter para enviar · Mayús + Enter para una nueva línea. Comprueba las
        fuentes de cada respuesta.
      </p>
      {dictation.error && (
        <InlineAlert status="error" className="composer-alert">
          {dictation.error}
        </InlineAlert>
      )}
      <input
        ref={fileInputRef}
        className="hidden-file"
        aria-label="Archivo adjunto"
        type="file"
        accept={DOCUMENT_ACCEPT}
        onChange={onFileChange}
      />
    </footer>
  );
}
