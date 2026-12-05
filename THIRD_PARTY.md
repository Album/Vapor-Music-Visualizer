# Third-party sources

Vapor Music’s composition and sound engine code is licensed under MIT. The synthesizers generate their sound procedurally.

The environmental voices are original implementations. The wind, freshwater, insect and shore events are synthesized from seeded noise and oscillators.

## Local conductor

The optional conductor uses Andrej Karpathy’s TinyLlamas stories260K model and tok512 vocabulary. The publisher marks the model repository MIT. The assets are pinned by SHA-256 and acquired separately. The MIT notice for the reference inference implementation is included in the package. [Pinned model card and files](https://huggingface.co/karpathy/tinyllamas/tree/0bd21da7698eaf29a0d7de3992de8a46ef624add/stories260K) · [Reference architecture](https://github.com/karpathy/llama2.c) · [License notice](licenses/tinyllamas.txt)

## Musical measurements

The composer uses a small table of aggregate interval, chord-transition and cadence counts. Soprano intervals were counted across 361 Bach chorales. The Bach Chorales dataset from the Digital and Cognitive Musicology Lab is dedicated to the public domain under CC0. [Source revision and attribution](https://github.com/DCMLab/bach_chorales/tree/b8169ca06d9e183c59f317cce3b3b1e369f70d78)

Chord-transition and cadence frequencies were counted across 54 Mozart sonata movements in the annotations by Johannes Hentschel, Markus Neuwirth and Martin Rohrmeier. The authors license their original annotations under CC BY-NC-SA 4.0. The distributed constants are aggregate observations. The annotated scores and note sequences remain with the source project. [Source revision, authors and license](https://github.com/DCMLab/mozart_piano_sonatas/tree/5337257a5318711e6302cfe85c3f1a6ade3c6271)
