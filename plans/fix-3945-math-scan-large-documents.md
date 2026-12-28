# Large Markdown documents render slowly because of the math extension (#3945)

`marked` calls `findMathBlockStart` for every paragraph and list text and passes the whole rest of the document. Without a `$$` ahead, each call read to the end.

The function now looks only at the text up to the first blank line, where the paragraph ends. A line of only spaces and tabs is blank too. A `$$` after it starts a block of its own, which the block tokenizer finds without this function.

Not changed: text and headings that follow each other without any blank line are still read to the end of that run.
