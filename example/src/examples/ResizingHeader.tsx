import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Tabs } from 'react-native-collapsible-tab';
import { ExampleHeader, makeItems, Row, type Item } from '../shared';

const items = makeItems(80);

/** The header changes height while collapsed, eg. when late data adds a line. */
export function ResizingHeader() {
  const [hasNote, setHasNote] = useState(false);
  const renderItem = ({ item }: { item: Item }) => (
    <Pressable onPress={() => setHasNote((shown) => !shown)}>
      <Row item={item} />
    </Pressable>
  );
  return (
    <Tabs.Container
      snapThreshold={0.5}
      renderHeader={() => (
        <ExampleHeader
          title="Resizing header"
          subtitle="Collapse the header, then tap a row: the tab bar stays put"
        >
          {hasNote ? <Text style={styles.note}>A line that arrived late</Text> : null}
        </ExampleHeader>
      )}
    >
      <Tabs.Tab name="one" label="One">
        <Tabs.FlatList<Item>
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
        />
      </Tabs.Tab>
      <Tabs.Tab name="two" label="Two">
        <Tabs.FlatList<Item>
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
        />
      </Tabs.Tab>
    </Tabs.Container>
  );
}

const styles = StyleSheet.create({
  note: { marginTop: 12, fontSize: 14, lineHeight: 24, color: '#444' },
});
