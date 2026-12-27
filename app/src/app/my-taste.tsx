import { useRouter } from "expo-router";
import { forgetTaste, useMyTaste } from "../my-taste";
import { checkWords } from "../order-words";
import { useConfirm } from "../ui/confirm";
import { TasteSteps } from "../ui/taste-steps";

/** What someone likes and never eats, from Settings, to change or delete it. */
export default function MyTasteScreen() {
  const taste = useMyTaste();
  const router = useRouter();
  const confirm = useConfirm();
  const close = () => (router.canGoBack() ? router.back() : router.replace("/settings"));
  return (
    <TasteSteps
      taste={taste}
      start={taste ? "check" : "say"}
      onDone={close}
      onClose={close}
      onDelete={
        taste &&
        (() =>
          confirm(checkWords.removeTitle, checkWords.removeText, checkWords.removeYes, () => {
            close();
            forgetTaste();
          }))
      }
    />
  );
}
