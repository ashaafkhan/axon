import { IMessage } from "../core/types.js";

export interface ModelProvider {
    complete(messages: IMessage[]): Promise<string>;
    stream?(messages: IMessage[]): AsyncIterable<string>;
}
