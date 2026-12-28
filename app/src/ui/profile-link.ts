import { type Href, useRouter } from "expo-router";
import { useProfile } from "../account";
import { type Cups, type Group, nameOf } from "../list-places";
import { useLists } from "../lists";
import { pageOf } from "../people";
import { nameOnPhone, useSharing } from "../sharing";

/**
 * Where someone's face leads. Undefined for yourself, and for the other guests at a visit unless you
 * share something with them too, because there would be nothing to see.
 */
export function useProfilePage({ isMeal = false }: Pick<Group, "isMeal"> = {}) {
  const me = useProfile()?.id;
  const { lists } = useLists();
  const sharers = useSharing().people;
  return (personId: string): Href | undefined => {
    if (personId === me) return undefined;
    const isInList = lists.some(({ people }) =>
      people.some(({ id, joined }) => id === personId && joined),
    );
    if (isInList || !isMeal) return { pathname: "/person/[id]", params: { id: personId } };
    const sharer = sharers.find(({ id }) => id === personId);
    return sharer && pageOf(nameOnPhone(sharer), personId);
  };
}

/** For one person's score on a cup. An average is nobody's. */
export function useCupLink(group: Group, other: Cups["other"]) {
  const router = useRouter();
  const pageFor = useProfilePage(group);
  const page = other && "personId" in other ? pageFor(other.personId) : undefined;
  if (!page || !other || !("personId" in other)) return undefined;
  const open = () => router.push(page);
  return {
    open,
    /** For the row that the cup is in, because screen readers don't reach inside it. */
    row: {
      accessibilityActions: [
        { name: "profile", label: `Open ${nameOf(group, other.personId)}’s profile` },
      ],
      onAccessibilityAction: open,
    },
  };
}
