import { createBook, addPage, setBookCover, listBooks } from '../db'
import { findCover } from './covers'

// Classic books whose text is public domain, so anyone can try Shruti
// without photographing a book first. Covers come from Open Library.
export const SAMPLE_BOOKS = [
  {
    title: 'Pride and Prejudice',
    author: 'Jane Austen',
    category: 'Romance',
    coverColor: '#831843',
    texture: 'cream',
    pages: [
      {
        chapterTitle: 'Chapter 1',
        text:
          'It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.\n\n' +
          'However little known the feelings or views of such a man may be on his first entering a neighbourhood, this truth is so well fixed in the minds of the surrounding families, that he is considered the rightful property of some one or other of their daughters.\n\n' +
          '“My dear Mr. Bennet,” said his lady to him one day, “have you heard that Netherfield Park is let at last?”\n\n' +
          'Mr. Bennet replied that he had not.',
      },
      {
        text:
          '“But it is,” returned she; “for Mrs. Long has just been here, and she told me all about it.”\n\n' +
          'Mr. Bennet made no answer.\n\n' +
          '“Do you not want to know who has taken it?” cried his wife impatiently.\n\n' +
          '“You want to tell me, and I have no objection to hearing it.”\n\n' +
          'This was invitation enough.',
      },
    ],
  },
  {
    title: "Alice's Adventures in Wonderland",
    author: 'Lewis Carroll',
    category: 'Fantasy',
    coverColor: '#1e3a8a',
    texture: 'white',
    pages: [
      {
        chapterTitle: 'Chapter 1: Down the Rabbit-Hole',
        text:
          'Alice was beginning to get very tired of sitting by her sister on the bank, and of having nothing to do: once or twice she had peeped into the book her sister was reading, but it had no pictures or conversations in it, “and what is the use of a book,” thought Alice “without pictures or conversations?”\n\n' +
          'So she was considering in her own mind (as well as she could, for the hot day made her feel very sleepy and stupid), whether the pleasure of making a daisy-chain would be worth the trouble of getting up and picking the daisies, when suddenly a White Rabbit with pink eyes ran close by her.',
      },
      {
        text:
          'There was nothing so very remarkable in that; nor did Alice think it so very much out of the way to hear the Rabbit say to itself, “Oh dear! Oh dear! I shall be late!”',
      },
    ],
  },
  {
    title: 'The Adventures of Sherlock Holmes',
    author: 'Arthur Conan Doyle',
    category: 'Mystery',
    coverColor: '#374151',
    texture: 'old',
    pages: [
      {
        chapterTitle: 'A Scandal in Bohemia',
        text:
          'To Sherlock Holmes she is always the woman. I have seldom heard him mention her under any other name. In his eyes she eclipses and predominates the whole of her sex.\n\n' +
          'It was not that he felt any emotion akin to love for Irene Adler. All emotions, and that one particularly, were abhorrent to his cold, precise but admirably balanced mind.',
      },
    ],
  },
  {
    title: 'Little Women',
    author: 'Louisa May Alcott',
    category: 'Classics',
    coverColor: '#14532d',
    texture: 'cream',
    pages: [
      {
        chapterTitle: 'Chapter 1: Playing Pilgrims',
        text:
          '“Christmas won’t be Christmas without any presents,” grumbled Jo, lying on the rug.\n\n' +
          '“It’s so dreadful to be poor!” sighed Meg, looking down at her old dress.\n\n' +
          '“I don’t think it’s fair for some girls to have plenty of pretty things, and other girls nothing at all,” added little Amy, with an injured sniff.\n\n' +
          '“We’ve got Father and Mother, and each other,” said Beth contentedly from her corner.',
      },
      {
        text:
          'The four young faces on which the firelight shone brightened at the cheerful words, but darkened again as Jo said sadly, “We haven’t got Father, and shall not have him for a long time.”',
      },
    ],
  },
  {
    title: 'Treasure Island',
    author: 'Robert Louis Stevenson',
    category: 'Adventure',
    coverColor: '#a16207',
    texture: 'old',
    pages: [
      {
        chapterTitle: 'Chapter 1: The Old Sea-dog at the Admiral Benbow',
        text:
          'Squire Trelawney, Dr. Livesey, and the rest of these gentlemen having asked me to write down the whole particulars about Treasure Island, from the beginning to the end, keeping nothing back but the bearings of the island, and that only because there is still treasure not yet lifted, I take up my pen in the year of grace 17—, and go back to the time when my father kept the Admiral Benbow inn, and the brown old seaman, with the sabre cut, first took up his lodging under our roof.',
      },
    ],
  },
  {
    title: 'The Secret Garden',
    author: 'Frances Hodgson Burnett',
    category: 'Children',
    coverColor: '#0e7490',
    texture: 'white',
    pages: [
      {
        chapterTitle: 'Chapter 1: There Is No One Left',
        text:
          'When Mary Lennox was sent to Misselthwaite Manor to live with her uncle everybody said she was the most disagreeable-looking child ever seen. It was true, too.\n\n' +
          'She had a little thin face and a little thin body, thin light hair and a sour expression.',
      },
    ],
  },
]

// Adds the sample books that aren't in the library yet. Returns how many were added.
export async function addSampleBooks(onProgress) {
  const have = new Set((await listBooks()).map((b) => b.title.toLowerCase()))
  const todo = SAMPLE_BOOKS.filter((s) => !have.has(s.title.toLowerCase()))
  let n = 0
  for (const s of todo) {
    onProgress?.(`Adding “${s.title}”…`)
    const book = await createBook({ title: s.title, author: s.author, category: s.category, coverColor: s.coverColor, texture: s.texture, font: 'serif' })
    for (const p of s.pages) await addPage(book.id, p)
    const cover = await findCover(s.title, s.author.split(' ').pop())
    if (cover) await setBookCover(book.id, cover)
    n++
  }
  return n
}
