import { hydrate } from "solid-js/web";
import { MetadataFixture } from "./metadata.fixture";

hydrate(() => <MetadataFixture />, document.querySelector("#app")!);
