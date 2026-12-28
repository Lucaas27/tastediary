import { useState } from "react";
import { sameName } from "../names";
import { linkNames } from "../linked";
import { sharerCalled, useNamed } from "../people";
import { usePeople } from "../places";
import { nameOnPhone, setNames, type Sharer } from "../sharing";
import { similarNames } from "../similar-names";
import { Button } from "./button";
import { NameRow, tapped } from "./name-row";
import { Sheet } from "./sheet";
import { Text } from "./text";
import { useWork } from "./work";

/** Every name in your diary that could be this person, with those that are ticked. */
export function NamesSheet({ sharer, onClose }: { sharer: Sharer; onClose: () => void }) {
  const known = usePeople();
  const people = useNamed();
  const { busy, problem, run } = useWork();
  const [picked, setPicked] = useState(sharer.names);
  const name = nameOnPhone(sharer);
  // As it was when this opened, so that nothing moves when it is ticked.
  const [all] = useState(() => {
    const visitsOf = (one: string) => known.find((other) => sameName(other.name, one))?.visits ?? 0;
    const free = known.filter((one) => !sharerCalled(one.name, people));
    const alike = similarNames(name, free);
    return [
      ...sharer.names.map((one) => ({ name: one, visits: visitsOf(one) })),
      ...alike,
      ...free.filter((one) => !alike.includes(one)).sort((a, b) => b.visits - a.visits),
    ];
  });
  return (
    <Sheet
      title={`Also in your diary as`}
      about={`Pick every name you’ve used for ${name}. They’ll show as one person.`}
      onClose={onClose}
      footer={
        <Button
          label="Done"
          disabled={busy}
          onPress={() =>
            run(async () => {
              if (sharer.isLinked) linkNames(sharer.id, picked);
              else await setNames(sharer.id, picked);
              onClose();
            })
          }
          style={{ borderRadius: 18 }}
        />
      }
    >
      {problem ? (
        <Text accessibilityRole="alert" weight={600}>
          {problem}
        </Text>
      ) : null}
      {all.map((one) => (
        <NameRow
          key={one.name}
          person={one}
          isPicked={picked.includes(one.name)}
          onPress={() => setPicked(tapped(picked, one.name))}
        />
      ))}
    </Sheet>
  );
}
