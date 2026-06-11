// Minimal type shim for json2csv v5 (ships no bundled types).
declare module 'json2csv' {
  export interface ParserOptions {
    fields?: any[];
    delimiter?: string;
    eol?: string;
    header?: boolean;
    [key: string]: any;
  }
  export class Parser {
    constructor(opts?: ParserOptions);
    parse(data: any): string;
  }
  export function parse(data: any, opts?: ParserOptions): string;
}
