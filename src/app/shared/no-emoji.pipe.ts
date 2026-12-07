import { Pipe, PipeTransform } from '@angular/core';

/** Drops the emoji / symbols in front of a text ("🔑 Oda kodu" → "Oda kodu") where a drawn icon is shown instead. */
export function noEmoji(text: string | null | undefined): string {
  return (text ?? '').replace(/^[^\p{L}\p{N}<"'(]+/u, '');
}

@Pipe({ name: 'noEmoji', standalone: true })
export class NoEmojiPipe implements PipeTransform {
  transform(text: string | null | undefined): string {
    return noEmoji(text);
  }
}
