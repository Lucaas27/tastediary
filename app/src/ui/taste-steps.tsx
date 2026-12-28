import { Mic } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  isEmpty,
  mostInList,
  longestFood,
  type MyTaste,
  noTaste,
  saveTaste,
  type TasteList,
  withMore,
} from "../my-taste";
import { sameName } from "../names";
import { checkWords, tasteWords } from "../order-words";
import { capital, listed } from "../places";
import { readSetting, saveSetting } from "../settings";
import { foods } from "../taste-foods";
import { sortTaste } from "../taste-said";
import { useTheme } from "../theme";
import { Button } from "./button";
import { Field } from "./field";
import { chipRow, FoodChip, LinkButton, OrderPage } from "./order-page";
import { TextButton } from "./place-search";
import { Sheet } from "./sheet";
import { Text } from "./text";
import { Tick } from "./tick";
import { useListening } from "./use-listening";
import { DownloadSheet, VoicePanel } from "./voice-parts";

/** A few to start from. "More" has the rest. */
const common: MyTaste = {
  loves: ["curry", "pizza", "crispy things", "ramen"],
  notKeen: ["mushrooms", "very spicy food", "coriander"],
  neverEats: ["meat", "pork", "fish", "dairy"],
};
const known = Object.values(foods).flat();
/** Apple asks for at most 100, of one or two words each. */
const expected = known.filter((food) => food.split(" ").length < 3).slice(0, 100);

const has = (list: string[], food: string) => list.some((one) => sameName(one, food));
const union = (a: string[], b: string[]) => [...a, ...b.filter((food) => !has(a, food))];

/**
 * Says or taps what someone likes, and then "Is this right?". Nothing is kept until they tap Continue.
 * It starts by asking them to say it, until they have a taste or once chose to tap.
 */
export function TasteSteps({
  taste,
  isFirst = false,
  onDone,
  onClose,
  onDelete,
}: {
  taste?: MyTaste;
  /** The first time it can be skipped, which goes on to the next step. */
  isFirst?: boolean;
  onDone: (taste: MyTaste) => void;
  onClose: () => void;
  onDelete?: () => void;
}) {
  const [step, setStep] = useState<"say" | "check">(() =>
    taste || readSetting("taste-tapped") ? "check" : "say",
  );
  const [chosen, setChosen] = useState(taste ?? noTaste);
  /** Every food that has been chosen, so that one stays where it is after another tap. */
  const [seen, setSeen] = useState(chosen);
  /** Whether there is something to check: a taste they had, or what they just said. */
  const [hasTold, setHasTold] = useState(taste !== undefined);
  const [isUnsorted, setIsUnsorted] = useState(false);
  const [more, setMore] = useState<TasteList>();

  const choose = (next: MyTaste) => {
    setChosen(next);
    setSeen((all) => ({
      loves: union(all.loves, next.loves),
      notKeen: union(all.notKeen, next.notKeen),
      neverEats: union(all.neverEats, next.neverEats),
    }));
  };
  const toggle = (list: TasteList, food: string) =>
    choose({
      ...chosen,
      [list]: has(chosen[list], food)
        ? chosen[list].filter((one) => !sameName(one, food))
        : [...chosen[list], food],
    });

  const voice = useListening(expected, (heard) => {
    const said = sortTaste(heard);
    setIsUnsorted(Object.values(said).every((list) => list.length === 0));
    setHasTold(true);
    choose(withMore(chosen, said));
    setStep("check");
  });

  if (voice.canListen === undefined) return null;
  const download = voice.needsDownload ? (
    <DownloadSheet onDone={voice.listen} onClose={voice.cancel} />
  ) : null;
  // From the choices it shows only while it listens, and then goes back to them.
  if (voice.canListen && (step === "say" || voice.isOpen)) {
    const soFar = withMore(chosen, sortTaste([voice.words]));
    return (
      <>
        <OrderPage
          title={tasteWords.title}
          about={tasteWords.about}
          skip={isFirst && step === "say" ? tasteWords.skip : undefined}
          onClose={step === "say" ? onClose : voice.cancel}
          footer={
            <>
              <Button
                label={tasteWords.say}
                icon={Mic}
                onPress={voice.start}
                style={{ borderRadius: 18 }}
              />
              <LinkButton
                label={tasteWords.tap}
                onPress={() => {
                  saveSetting("taste-tapped", "yes");
                  setStep("check");
                }}
              />
            </>
          }
          panel={voice.isOpen ? <VoicePanel voice={voice} /> : undefined}
        >
          <View>
            {tasteWords.prompts.map((prompt, at) => (
              <Prompt key={prompt.list} {...prompt} said={soFar[prompt.list]} isFirst={at === 0} />
            ))}
          </View>
        </OrderPage>
        {download}
      </>
    );
  }

  return (
    <>
      <OrderPage
        title={voice.canListen && hasTold ? checkWords.title : tasteWords.title}
        about={isUnsorted ? tasteWords.unsorted : undefined}
        skip={isFirst ? tasteWords.skip : undefined}
        onClose={onClose}
        footer={
          <>
            <Button
              label={checkWords.yes}
              onPress={() => {
                saveTaste(chosen);
                onDone(chosen);
              }}
              style={{ borderRadius: 18 }}
            />
            {voice.canListen ? (
              <Button
                label={hasTold || !isEmpty(chosen) ? checkWords.sayMore : tasteWords.say}
                icon={Mic}
                tone="soft"
                onPress={voice.start}
                style={{ borderRadius: 18, marginTop: 6 }}
              />
            ) : null}
          </>
        }
      >
        {checkWords.lists.map(({ list, title, about }) => (
          <Foods
            key={list}
            title={title}
            about={about}
            shown={union(seen[list], common[list])}
            chosen={chosen[list]}
            onToggle={(food) => toggle(list, food)}
            onMore={() => setMore(list)}
          />
        ))}
        <SmallPrint text={checkWords.private} />
        <SmallPrint text={checkWords.allergy} />
        {onDelete ? <LinkButton label={checkWords.remove} onPress={onDelete} /> : null}
      </OrderPage>
      {more ? (
        <MoreFoods
          title={checkWords.lists.find(({ list }) => list === more)!.title}
          chosen={chosen[more]}
          onToggle={(food) => toggle(more, food)}
          onClose={() => setMore(undefined)}
        />
      ) : null}
      {download}
    </>
  );
}

export function SmallPrint({ text }: { text: string }) {
  const { colours } = useTheme();
  return (
    <Text size={14} colour={colours.muted} style={{ lineHeight: 20 }}>
      {text}
    </Text>
  );
}

/** What to talk about. It is ticked, and says what was heard, once they have. */
function Prompt({
  title,
  example,
  said,
  isFirst,
}: {
  title: string;
  example: string;
  said: string[];
  isFirst: boolean;
}) {
  const { colours } = useTheme();
  const isSaid = said.length > 0;
  return (
    <View
      accessible
      accessibilityState={{ checked: isSaid }}
      style={[styles.prompt, { borderColor: colours.saucer, borderTopWidth: isFirst ? 0 : 1 }]}
    >
      <Tick checked={isSaid} />
      <View style={{ flex: 1, gap: 3 }}>
        <Text weight={600} size={18}>
          {title}
        </Text>
        <Text colour={isSaid ? colours.ink : colours.muted} style={{ lineHeight: 22 }}>
          {isSaid ? capital(listed(said)) : example}
        </Text>
      </View>
    </View>
  );
}

function Foods({
  title,
  about,
  shown,
  chosen,
  onToggle,
  onMore,
}: {
  title: string;
  about?: string;
  shown: string[];
  chosen: string[];
  onToggle: (food: string) => void;
  onMore: () => void;
}) {
  const { colours } = useTheme();
  const isFull = chosen.length >= mostInList;
  return (
    <View style={{ gap: 10 }}>
      <View style={{ gap: 2 }}>
        <Text accessibilityRole="header" weight={600} size={18}>
          {title}
        </Text>
        {about ? (
          <Text size={15} colour={colours.muted}>
            {about}
          </Text>
        ) : null}
      </View>
      <View style={chipRow}>
        {shown.map((food) => {
          const isChosen = has(chosen, food);
          return (
            <FoodChip
              key={food}
              label={capital(food)}
              isChosen={isChosen}
              disabled={isFull && !isChosen}
              onPress={() => onToggle(food)}
            />
          );
        })}
        <View style={{ justifyContent: "center", paddingHorizontal: 6 }}>
          <TextButton
            label={checkWords.more}
            accessibilityLabel={`${checkWords.more}, ${title}`}
            onPress={onMore}
          />
        </View>
      </View>
      {isFull ? <SmallPrint text={checkWords.full} /> : null}
    </View>
  );
}

/** Every food there is to pick, and a box to type anything else. */
function MoreFoods({
  title,
  chosen,
  onToggle,
  onClose,
}: {
  title: string;
  chosen: string[];
  onToggle: (food: string) => void;
  onClose: () => void;
}) {
  const { colours } = useTheme();
  const [text, setText] = useState("");
  const typed = text.trim().replaceAll(/\s+/g, " ");
  const isFull = chosen.length >= mostInList;
  const own = chosen.filter((food) => !has(known, food));
  const groups = [
    { name: "", all: own },
    ...Object.entries(foods).map(([name, all]) => ({ name, all })),
  ]
    .map(({ name, all }) => ({
      name,
      all: all.filter((food) => food.toLowerCase().includes(typed.toLowerCase())),
    }))
    .filter(({ all }) => all.length > 0);
  const canAdd = typed !== "" && !has(known, typed) && !has(chosen, typed);
  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={<Button label={checkWords.done} onPress={onClose} style={{ borderRadius: 18 }} />}
    >
      <Field
        label={checkWords.search}
        value={text}
        onChangeText={setText}
        maxLength={longestFood}
        clearButtonMode="while-editing"
        returnKeyType="done"
      />
      {isFull ? <SmallPrint text={checkWords.full} /> : null}
      {canAdd ? (
        <View style={chipRow}>
          <FoodChip
            label={checkWords.add(typed)}
            isChosen={false}
            disabled={isFull}
            onPress={() => {
              onToggle(typed);
              setText("");
            }}
          />
        </View>
      ) : null}
      {groups.map(({ name, all }) => (
        <View key={name} style={{ gap: 8, paddingTop: 4 }}>
          {name ? (
            <Text accessibilityRole="header" size={15} weight={600} colour={colours.muted}>
              {name}
            </Text>
          ) : null}
          <View style={chipRow}>
            {all.map((food) => {
              const isChosen = has(chosen, food);
              return (
                <FoodChip
                  key={food}
                  label={capital(food)}
                  isChosen={isChosen}
                  disabled={isFull && !isChosen}
                  onPress={() => onToggle(food)}
                />
              );
            })}
          </View>
        </View>
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  prompt: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 16 },
});
