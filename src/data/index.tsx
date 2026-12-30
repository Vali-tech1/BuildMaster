import { artikujt } from "@/data/artikujt";
import { Link } from "expo-router";
import { FlatList, StyleSheet, Text } from "react-native";

export default function Index() {
  return (
    <FlatList
      data={artikujt}
      keyExtractor={(item) => item.id}
      renderItem={({ item }) => (
        <Link
          href={{ pathname: "./artikull/[id]", params: { id: item.id } }}
          style={styles.rreshti}
        >
          <Text>{item.titulli}</Text>
        </Link>
      )}
    />
  );
}
const styles = StyleSheet.create({ rreshti: { padding: 16 } });