import { paddleStack } from '../../../config/paddleStack'
import { Icon } from '../Icon'
import { saveImages, shareOrDownloadMany } from '../shareImage'

const { share } = paddleStack

/** What Save or Share does with the pictures. */
export type Send = typeof saveImages | typeof shareOrDownloadMany

/** Save and Share, under the studio's tabs and under a card seen full screen (T13.1). */
export function CardActions({ disabled, onSend }: { disabled: boolean; onSend: (how: Send) => void }) {
  return (
    <div className="sc-actions">
      <button type="button" className="sc-save" disabled={disabled} onClick={() => onSend(saveImages)}>
        <Icon name="save" size={20} />
        {share.saveButton}
      </button>
      <button type="button" className="sc-share" disabled={disabled} onClick={() => onSend(shareOrDownloadMany)}>
        <Icon name="share" size={20} />
        {share.shareButton}
      </button>
    </div>
  )
}
