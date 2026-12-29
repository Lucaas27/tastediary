import { Coffee, type LucideProps, Soup } from "lucide-react-native";
import type { DishGroup } from "../dish-groups";

/** Stands for a dish. Never a number in a cup, which would look like a score. */
export function BestIcon({ group, ...rest }: { group: DishGroup } & LucideProps) {
  const Icon = group === "coffee" ? Coffee : Soup;
  return <Icon {...rest} />;
}
