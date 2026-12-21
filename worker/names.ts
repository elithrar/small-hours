// Keep all three words easy to read aloud and spell on a phone.
const moods = `airy brave bright calm cozy cuddly curly dandy dear dreamy eager fluffy
  fuzzy gentle giggly happy hoppy jolly kind lazy light little lively lucky merry
  mild misty peppy quiet rosy round silly sleepy snug soft sunny sweet tiny warm
  wiggly wild wise bubbly bouncy breezy chirpy clever dainty friendly golden grand
  joyful leafy mellow mini nimble playful pretty shy small smiley starry teeny
  tender toasty twinkly wee woolly yawning zippy`.split(/\s+/);

const colors = `acorn almond amber angel apple aqua apricot autumn berry birch blue bubble
  butter candy caramel cherry cocoa coral cotton cream daisy dawn dream fern
  fig flower frost ginger honey indigo jade lemon lilac lime maple melon mint
  moon morning moss oat olive orange peach peanut pear petal pine pink plum
  poppy purple rain rainbow rose ruby sage sand sea silver sky snow spring
  star summer sun teal vanilla violet willow winter yellow clover sugar peachy
  dew ember ocean honeydew`.split(/\s+/);

const friends = `bear bee bird bunny button chick chipmunk cloud cub deer duck duckling
  fawn finch fox frog giraffe goat goose hare hedgehog kitten koala lamb lion
  llama loon mouse nest otter owl panda penguin piglet pony pup puppy rabbit
  robin seal sheep sloth sparrow swan tiger turtle whale zebra badger bat
  beaver bug cake calf cat colt cookie dove fish gecko hippo joey kiwi ladybug
  muffin puffin quail sealion shell snail squirrel tot wren baby pea sprout
  pebble sock blanket bearcub bootie moonbeam`.split(/\s+/);

function pick(words: string[]) {
  const n = crypto.getRandomValues(new Uint32Array(1))[0]!;
  return words[Math.floor((n / 2 ** 32) * words.length)];
}

export function newName() {
  return [pick(moods), pick(colors), pick(friends)].join("-");
}
