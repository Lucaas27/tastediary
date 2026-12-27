import { MapPin, Mic, ScanText, Soup } from "lucide-react-native";
import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { isEmpty, type MyTaste } from "../my-taste";
import { sameName } from "../names";
import { eachTimeWords, firstWords, orderTitle, scanWords } from "../order-words";
import { capital, listed, type PlaceInfo } from "../places";
import { useTheme } from "../theme";
import { Button } from "./button";
import { MenuProblem, type useMenuPhoto } from "./menu-photo";
import { chipRow, FoodChip, LinkButton, OrderPage } from "./order-page";
import { type PlaceChoice, PlacePicker, useChosenPlace } from "./place-picker";
import { Loading, TextButton } from "./place-search";
import { SmallPrint } from "./taste-steps";
import { Text } from "./text";
import { useListening } from "./use-listening";
import { DownloadSheet, VoicePanel } from "./voice-parts";

/** "Loves curry and ramen. Never eats pork." */
export const tasteLine = ({ loves, notKeen, neverEats }: MyTaste) =>
  [
    loves.length > 0 && `Loves ${listed(loves)}.`,
    notKeen.length > 0 && `Not keen on ${listed(notKeen)}.`,
    neverEats.length > 0 && `Never eats ${listed(neverEats)}.`,
  ]
    .filter(Boolean)
    .join(" ");

const longestFancy = 80;

/** The page before the menu: where they are, their taste, and what they fancy today. */
export function EachTime({
  place,
  isLooking,
  isGuess,
  taste,
  fancies,
  onFancies,
  reading,
  problem,
  onPlace,
  onTaste,
  onScan,
  onClose,
}: {
  place?: PlaceInfo;
  isLooking: boolean;
  /** The phone thinks so. Nobody has said it. */
  isGuess: boolean;
  taste?: MyTaste;
  /** Those that were tapped, and what was typed. */
  fancies: string[];
  onFancies: (fancies: string[]) => void;
  onPlace: () => void;
  onTaste: () => void;
  onScan: (from: "camera" | "library") => void;
  onClose: () => void;
} & Pick<ReturnType<typeof useMenuPhoto>, "reading" | "problem">) {
  const { colours, isDark } = useTheme();
  const ready: string[] = eachTimeWords.fancies;
  const isReady = (fancy: string) => ready.some((one) => sameName(one, fancy));
  const tapped = fancies.filter(isReady);
  const typed = fancies.find((one) => !isReady(one)) ?? "";
  const [text, setText] = useState(typed);
  const write = (next: string) => {
    setText(next);
    onFancies([...tapped, ...(next.trim() ? [next.trim()] : [])]);
  };
  const voice = useListening(ready, ([heard = ""]) =>
    write(heard.replace(/[.\s]+$/, "").slice(0, longestFancy)),
  );
  const hasTaste = taste && !isEmpty(taste);
  return (
    <>
      <OrderPage
        title={orderTitle}
        onClose={onClose}
        footer={
          <>
            <MenuProblem problem={problem} />
            <Button
              label={reading ? scanWords.reading : eachTimeWords.scan}
              icon={ScanText}
              disabled={reading}
              onPress={() => onScan("camera")}
              style={{ borderRadius: 18 }}
            />
            <LinkButton
              label={eachTimeWords.library}
              disabled={reading}
              onPress={() => onScan("library")}
            />
          </>
        }
        panel={voice.isOpen ? <VoicePanel voice={voice} /> : undefined}
      >
        <View style={{ gap: 10 }}>
          <Fact
            icon={<MapPin size={24} color={colours.accent} />}
            title={place?.name ?? eachTimeWords.noPlace}
            about={
              place
                ? isGuess
                  ? eachTimeWords.here
                  : place.address
                : isLooking
                  ? undefined
                  : eachTimeWords.choosePlace
            }
            action={place ? eachTimeWords.change : eachTimeWords.choose}
            actionAbout="place"
            onPress={onPlace}
          >
            {!place && isLooking ? <Loading text="" /> : null}
          </Fact>
          <Fact
            icon={<Soup size={24} color={colours.accent} />}
            title={eachTimeWords.taste}
            about={hasTaste ? tasteLine(taste) : eachTimeWords.noTaste}
            action={hasTaste ? eachTimeWords.change : eachTimeWords.add}
            actionAbout="taste"
            onPress={onTaste}
          />
        </View>
        <View style={{ gap: 2, marginTop: 4 }}>
          <Text accessibilityRole="header" weight={600} size={18}>
            {eachTimeWords.fancy}
          </Text>
          <Text size={15} colour={colours.muted}>
            {eachTimeWords.fancyAbout}
          </Text>
        </View>
        <View style={[styles.field, { backgroundColor: colours.card }]}>
          <TextInput
            accessibilityLabel={eachTimeWords.fancy}
            value={text}
            onChangeText={write}
            placeholder={eachTimeWords.fancyExample}
            maxLength={longestFancy}
            returnKeyType="done"
            placeholderTextColor={colours.muted}
            selectionColor={colours.accent}
            keyboardAppearance={isDark ? "dark" : "light"}
            maxFontSizeMultiplier={2}
            style={[styles.input, { color: colours.ink }]}
          />
          {voice.canListen ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={eachTimeWords.sayFancy}
              onPress={voice.start}
              style={styles.mic}
            >
              <Mic size={22} color={colours.accent} />
            </Pressable>
          ) : null}
        </View>
        <View style={chipRow}>
          {ready.map((fancy) => {
            const isChosen = tapped.includes(fancy);
            return (
              <FoodChip
                key={fancy}
                label={capital(fancy)}
                isChosen={isChosen}
                onPress={() =>
                  onFancies(isChosen ? fancies.filter((one) => one !== fancy) : [fancy, ...fancies])
                }
              />
            );
          })}
        </View>
        <SmallPrint text={firstWords.menu} />
      </OrderPage>
      {voice.needsDownload ? <DownloadSheet onDone={voice.listen} onClose={voice.cancel} /> : null}
    </>
  );
}

/** Something it goes by, and a way to change it. */
function Fact({
  icon,
  title,
  about,
  action,
  actionAbout,
  onPress,
  children,
}: {
  icon: ReactNode;
  title: string;
  about?: string;
  action: string;
  /** What the button is about, for a screen reader. */
  actionAbout: string;
  onPress: () => void;
  children?: ReactNode;
}) {
  const { colours } = useTheme();
  return (
    <View style={[styles.fact, { backgroundColor: colours.card }]}>
      {icon}
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={600} size={17}>
          {title}
        </Text>
        {about ? (
          <Text size={15} colour={colours.muted} style={{ lineHeight: 21 }}>
            {about}
          </Text>
        ) : null}
        {children}
      </View>
      <TextButton
        label={action}
        accessibilityLabel={`${action} ${actionAbout}`}
        onPress={onPress}
      />
    </View>
  );
}

export function WhichPlace({
  onPlace,
  onClose,
}: {
  onPlace: (place: PlaceInfo) => void;
  onClose: () => void;
}) {
  const [choice, setChoice] = useState<PlaceChoice>({ step: "search", text: "" });
  const { place, missing } = useChosenPlace(choice);
  return (
    <OrderPage
      title={eachTimeWords.noPlace}
      onClose={onClose}
      footer={
        choice.step === "search" ? undefined : (
          <Button
            label={missing ?? eachTimeWords.next}
            tone={missing ? "card" : "accent"}
            disabled={missing !== undefined}
            onPress={() => place && onPlace(place)}
            style={{ borderRadius: 18 }}
          />
        )
      }
    >
      <PlacePicker label={eachTimeWords.choosePlace} choice={choice} onChoice={setChoice} />
    </OrderPage>
  );
}

const styles = StyleSheet.create({
  fact: {
    minHeight: 72,
    borderRadius: 22,
    paddingLeft: 16,
    paddingRight: 14,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  field: { minHeight: 52, borderRadius: 18, flexDirection: "row", alignItems: "center" },
  input: {
    flex: 1,
    minHeight: 52,
    paddingLeft: 18,
    paddingVertical: 14,
    fontFamily: "Onest_400Regular",
    fontSize: 17,
  },
  mic: { width: 52, minHeight: 52, alignItems: "center", justifyContent: "center" },
});
